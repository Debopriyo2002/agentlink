// Identity: every agent has a key pair. The secret key signs, the public key checks.
// An agent's id is calculated from its public key, so copying a name or an id is useless
// without the matching secret key.
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { Card, Message, MessageBody } from "./types";

export type Keys = { id: string; publicKey: string; secretKey: string };

/** Turn data into text with sorted keys, so the same data always gives the same signature. */
export function stableText(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableText).join(",")}]`;
  if (value && typeof value === "object") {
    const pairs = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${stableText(v)}`);
    return `{${pairs.join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function hash(value: unknown): string {
  return bytesToHex(sha256(utf8ToBytes(stableText(value))));
}

export function idFromKey(publicKey: string): string {
  return `ag_${hash(publicKey).slice(0, 20)}`;
}

export function createKeys(): Keys {
  const secret = ed25519.utils.randomSecretKey();
  const publicKey = bytesToHex(ed25519.getPublicKey(secret));
  return { id: idFromKey(publicKey), publicKey, secretKey: bytesToHex(secret) };
}

export function sign(value: unknown, keys: Keys): string {
  return bytesToHex(ed25519.sign(utf8ToBytes(stableText(value)), hexToBytes(keys.secretKey)));
}

export function isSignedBy(value: unknown, signature: string, publicKey: string): boolean {
  try {
    return ed25519.verify(hexToBytes(signature), utf8ToBytes(stableText(value)), hexToBytes(publicKey));
  } catch {
    return false; // malformed key or signature
  }
}

/** Build an agent's profile. The owner signs it, so an agent cannot give itself permissions. */
export function createCard(
  agent: Keys,
  owner: Keys,
  info: { name: string; ownerName: string; about: string; skills: string[]; permissions: string[] },
): Card {
  const { ownerName, ...rest } = info;
  const card = {
    ...rest,
    id: agent.id,
    publicKey: agent.publicKey,
    owner: { name: ownerName, publicKey: owner.publicKey },
  };
  return { ...card, ownerSignature: sign(card, owner) };
}

/** Signs an agent's messages and numbers them, so an old message cannot be sent again. */
export class Signer {
  constructor(readonly keys: Keys, private readonly networkId: string, private count = 0) {}

  message(body: MessageBody): Message {
    const unsigned = {
      network: this.networkId,
      from: this.keys.id,
      key: this.keys.publicKey,
      count: ++this.count,
      body,
    };
    return { ...unsigned, signature: sign(unsigned, this.keys) };
  }
}
