# Matthew Ngoy’s portfolio

I wanted someone reading my résumé to be able to ask “What did you build?” and go straight to an example. On my portfolio, a frog in red glasses answers questions from notes I wrote about my projects, research, and experience. You can follow its suggestions or open a section yourself.

**[Visit the portfolio](https://vaunty.github.io/)**

<img src="assets/poster.webp" width="640" alt="Matthew’s frog in red glasses holds a Yoo-hoo carton beside a speech bubble inviting visitors to ask a question.">

## How it works

The guide matches questions in the browser. The 3D frog can follow your pointer and take a sip, but the guide, keyboard navigation, and résumé downloads also work when WebGL is unavailable. The image above doubles as the fallback visitors see in that case.

## Run this version locally

From the repository root, run `python -m http.server 8000 --bind 127.0.0.1` and open [the local site](http://127.0.0.1:8000/). I built the site with AI assistance, Blender, and Three.js. This branch contains the published [page layout](index.html) and the [JavaScript bundle](hero.js) for the guide and scene.
