# Dash: design

Draft 2, for the movement team. The numbers are first guesses.

## What the player gets

Press a button, cross **4.5 metres** in a blink, and keep the momentum on the way out. The dash is the answer to "I'm cornered" and the way into every fight.

- Works from idle, run and jump
- Cancels light attacks and reloading
- Cannot be used while stunned or grabbed
- Goes through anything shorter than the player and stops at the rest: wolves no, archers and knights yes
- Leaves a short trail behind the player

## Numbers

| Value | First guess | Why |
|---|---:|---|
| Distance | 4.5 m | One arena tile |
| Time | 180 ms | Shorter than a blink reads as a teleport |
| Cooldown | 1.2 s | Two dashes cross the arena, not three |
| Stamina | 25 of 100 | Four in a row, then you have to fight |

> In the last test, 9 of 12 players dashed *into* the boss, not away from it.

## How it starts

1. Press the dash button.
2. The direction comes from the left stick.
3. With no direction, dash the way the camera looks.

The dash is not allowed for 0.3 s after landing, so that jumping out of trouble is a choice and not a habit.

```json
{
  "dash": { "distance": 4.5, "time": 0.18, "cooldown": 1.2 },
  "cost": { "stamina": 25 }
}
```

## Feel

The camera follows with a small delay of `80 ms`, so the speed is felt. The controller gives one short, sharp tick at the start and a very soft one when the player has control again.

## Still open

- [ ] Does an air dash count as the one jump you have left?
- [ ] What happens at a ledge? It should stop, unless you hold the button.
- [x] Does it work on ice? Yes, and it goes further.
