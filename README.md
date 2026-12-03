# Matthew Ngoy’s portfolio

Pick Mountain Dew from the vending machine and you’ll open my projects. If you arrive with a question instead, ask the frog. I wanted someone reading my résumé to be able to find a specific example of my work in a few clicks.

**[Visit my portfolio](https://vaunty.github.io/)**

<img src="docs/images/readme/full-body-home.webp" width="920" alt="The full-body frog stands beside a red vending machine, holding a Yoo-hoo carton. The guide introduces Matthew in a speech bubble to the left.">

*The full-body frog in the local preview. The setup below opens this version.*

## Why a vending machine?

Eight drinks gave me room for projects, research, experience and both résumés. On a phone, the cabinet keys were too small to read at their normal size. **Choose a drink** brings them within reach. From **Projects**, you can open an entry like CougarCTF, share a link to that exact card, or use Back to return.

<img src="docs/images/readme/phone-keys.webp" width="245" alt="Phone view after zooming in. The cabinet’s eight keys fill the screen, including Projects in the upper right."> <img src="docs/images/readme/phone-project.webp" width="245" alt="The CougarCTF project on a phone, with a description of the reference-solver checks and expandable links and contributor credits.">

The frog answers from notes I wrote. Its links and the section controls load before the 3D renderer, so visitors can still explore if WebGL fails. I designed and playtested the experience. Development was AI-assisted. [Design decisions](docs/ux-design.md) · [Build history and images](docs/development.md)

Pick **Mood Junkie** from the music menu and the scene changes with the playlist. The frog wears Finn’s hood and backpack, and the treehouse appears behind the cabinet.

<img src="docs/images/readme/playlist-world.webp" width="760" alt="The full-body frog wears Finn’s white hood and blue shirt in front of the treehouse. The selected playlist’s player is open in the lower right.">

## Run locally

Use Node.js 24. The Blender exports are included.

```sh
npm ci
npm test
npm run dev
```

Open [the local site](http://localhost:4173/). Rebuild after source edits. To try the full-body frog, run `npm run build -- --rig-review` and open [the full-body view](http://localhost:4173/?glb=assets/mascot-rigged-arm-review.glb) with the local server running.

## Credits

The optional activity feed uses a Cloudflare Worker. [Integrations and setup](INTEGRATIONS.md) · [Gallery camera license](assets/GALLERY_CAMERA_LICENSE.md)

Drink brands, game sounds, Spotify branding and playlist covers belong to their owners. The Mood Junkie artwork credits Pangborn, after Moebius and Ward. THE FINALS statistics come from Finals.ID under CC BY-NC-SA 4.0.
