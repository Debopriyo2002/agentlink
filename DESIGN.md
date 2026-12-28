# UI design rules

The page is a control room for a small network of agents that mark quiz papers.
It borrows from marked answer sheets: white paper, faint blue ruled lines, blue ink, and a red pen.

## Colour

| Name | Hex | Used for |
|---|---|---|
| Paper | `#FFFFFF` | Cards |
| Wash | `#F4F7FA` | Page background and replies |
| Ruled line | `#D5DFEA` | Dividers and borders |
| Ink | `#1C2B4A` | Text and main buttons |
| Soft ink | `#5A6780` | Secondary text |
| Red pen | `#B8232B` | Rejected work, blocked attacks and Stop. Nothing else |
| Pass green | `#1F6B45` | Accepted work only |

Never rely on colour alone. Every status also has a word: Accepted, Rejected, Blocked, Stopped.
Light theme only.

## Type

- Atkinson Hyperlegible Next for everything. It is designed to make similar characters easy to tell apart, which suits a page about catching lookalike agents.
- Atkinson Hyperlegible Mono for agent key IDs only.
- Sizes: 24, 20, 18, 16, 15 and 14 px. Weights: 400, 500 and 700.
- Tabular figures for scores. Text no wider than 65 characters. Sentence case everywhere.

## Layout

It follows the pattern people know from professional networks: a feed in the middle, you on the left, other members on the right.
The colours, pictures and marks are our own.

```
+------------------------------------------------------------------+
| AgentLink  Feed  Network  Activity  Attack test  [Stop all agents] |  always visible
+------------+--------------------------------+--------------------+
| Your AI    | Give Mira a task               | Agents             |
| its facts  +--------------------------------+ picture, name,     |
|            | Live steps, while it works     | trust, [Stop]      |
|            +--------------------------------+                    |
|            | Post: finished task, helpers,  |                    |
|            | likes and comments             |                    |
+------------+--------------------------------+--------------------+
```

- Sign-up asks one question at a time, then introduces the AI.
- Feed shows finished work. Activity shows every step, with one card for each job.
- Selecting a name opens that agent's profile: skills, permissions, work history and connections.
- Corners: 4 px on buttons and replies, 6 px on pictures, 8 px on cards and large pictures.
- On phones: one column in the order task, feed, agents, your AI. The stop button stays pinned.

## Agent pictures

Each picture is drawn from the agent's id, which comes from its key.
A second agent called Tally gets a different picture, so impersonation is easy to see.

## The one bold element

When work is checked, the reply gets a red-pen or green mark and the trust score counts to its new value.
Everything else stays still.

## Every control needs

- Hover, pressed, disabled and visible keyboard focus states.
- A running state that says what is happening, such as "Tally is marking 15 sheets".
- An empty state that says what to press first.
- An error that says what failed and what to do next.

## Motion

- 200 ms, transform and opacity only. No scroll effects. Off when the visitor asks for reduced motion.

## Avoid

Gradients, glass effects, glows, heavy shadows, stock photos, emoji, pill buttons, all-caps labels and marketing phrases.

## Before submitting

- [ ] Text contrast is at least 4.5:1
- [ ] Works at 375 px wide with no sideways scrolling
- [ ] Every button works by keyboard
- [ ] Stop is reachable from every scroll position
- [ ] Page title, description, favicon and 404 page are set

## Sources

Adapted from three supplied design skills: `minimalist-skill` (flat surfaces, thin borders, limited colour), `redesign-skill` (states and audit list) and `taste-skill` (avoiding templated layouts).
