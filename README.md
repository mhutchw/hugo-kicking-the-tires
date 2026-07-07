# hugo-kicking-the-tires
## Soft-body physics playground

`portfolio/static/softbody/index.html` is a self-contained 3D soft-body demo —
a jelly cube you can grab, throw, and watch jiggle and settle. It uses Verlet
integration with iterative distance-constraint solving (216 particles, ~2400
constraints) and renders with raw WebGL2. No dependencies.

- Served by Hugo at `/softbody/` (`hugo server` from `portfolio/`), or just
  open the file directly in a browser.
- Controls: drag the cube to grab & throw it, drag empty space to orbit,
  scroll to zoom. Sliders adjust gravity and constraint stiffness.
