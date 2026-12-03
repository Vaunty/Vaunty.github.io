# Matthew Ngoy’s portfolio

Pick Mountain Dew from the vending machine and you’ll open my projects. If you arrive with a question instead, ask the frog. I wanted someone reading my résumé to be able to find a specific example of my work in a few clicks.

**[Visit my portfolio](https://vaunty.github.io/)**

<img src="docs/images/readme/2026-12-03-home-default.webp" width="920" alt="A frog holding a Yoo-hoo carton sits beside a stocked red vending machine. Eight labeled keys open portfolio sections, and a question field sits below the scene.">

## Why a vending machine?

Eight drinks gave me room for projects, research, experience and both résumés. The hard part was making tiny cabinet keys usable on a phone. **Choose a drink** brings the same keys closer. Once a section opens, you can read it, copy a link to a specific card, or use your browser’s Back button.

The frog answers from notes I wrote. Its links and the section controls load before the 3D renderer, so visitors can still explore if WebGL fails. I designed and playtested the experience. Development was AI-assisted. [Design decisions](docs/ux-design.md) · [Build history and images](docs/development.md)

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
