// CakeDesk — isometric voxel Christmas bakery
// One SVG, drawn from a single projection function, so every block lines up.
// All styles live in this file. It renders in normal page flow (bottom of the page).

const U = 14; // screen half-width of one grid cell
const V = 7; // screen half-height of one grid cell
const Z = 14; // screen height of one unit of elevation

// +x runs down-right, +y runs down-left, +z runs up
const project = (x, y, z) => [(x - y) * U, (x + y) * V - z * Z];

const toPoints = (vertices) =>
  vertices
    .map(([x, y, z]) =>
      project(x, y, z)
        .map((n) => n.toFixed(2))
        .join(",")
    )
    .join(" ");

// A flat rectangle lying on the y = const plane (the face that looks down-left)
const leftFace = (y, x1, x2, z1, z2) => [
  [x1, y, z1],
  [x2, y, z1],
  [x2, y, z2],
  [x1, y, z2],
];

// A flat rectangle lying on the x = const plane (the face that looks down-right)
const rightFace = (x, y1, y2, z1, z2) => [
  [x, y1, z1],
  [x, y2, z1],
  [x, y2, z2],
  [x, y1, z2],
];

// A flat rectangle lying on the z = const plane (a top face)
const topFace = (z, x1, x2, y1, y2) => [
  [x1, y1, z],
  [x2, y1, z],
  [x2, y2, z],
  [x1, y2, z],
];

// Palettes are [top, left, right]; light comes from above and the left
const C = {
  snow: ["#f7fcff", "#cfe6f6", "#aacce4"],
  trunk: ["#9b6b46", "#7f5538", "#664329"],
  green1: ["#3f9a6a", "#2f7d56", "#245f43"],
  green2: ["#4aa874", "#37895f", "#2a6a4a"],
  green3: ["#58b57e", "#3f9468", "#307653"],
  green4: ["#66c08a", "#4aa073", "#37805c"],
  gold: ["#ffe9a0", "#f5c65d", "#d9a63e"],
  slab: ["#efc796", "#c28a58", "#9a6540"],
  counter: ["#e6b57c", "#b77c4e", "#8c5836"],
  cake: ["#c98a55", "#a55d35", "#7d4328"],
  filling: ["#f0c38e", "#e7b37a", "#c48f5c"],
  icing: ["#fffaf0", "#f4e3c4", "#dcc79f"],
  fruit: ["#a03a50", "#782b3b", "#5a1f2c"],
  kraft: ["#ecd7b6", "#d6b78e", "#b18c67"],
  lid: ["#f8ead3", "#e2c9a3", "#bd9a72"],
  ribbon: ["#c8505e", "#a94350", "#85333e"],
  bow: ["#e8838e", "#cf6570", "#a94c56"],
};

function Box({ x, y, z, w, d, h, c }) {
  const [top, left, right] = c;
  return (
    <g>
      <polygon points={toPoints(leftFace(y + d, x, x + w, z, z + h))} fill={left} />
      <polygon points={toPoints(rightFace(x + w, y, y + d, z, z + h))} fill={right} />
      <polygon points={toPoints(topFace(z + h, x, x + w, y, y + d))} fill={top} />
    </g>
  );
}

function Sparkle({ cx, cy, s, delay }) {
  const d = `M${cx},${cy - s} Q${cx},${cy} ${cx + s},${cy} Q${cx},${cy} ${cx},${cy + s} Q${cx},${cy} ${cx - s},${cy} Q${cx},${cy} ${cx},${cy - s}Z`;
  return (
    <path
      className="cd-sparkle"
      d={d}
      fill="#ffffff"
      stroke="#9cc9e8"
      strokeWidth=".5"
      style={{ animationDelay: `${delay}s` }}
    />
  );
}

const TREE_LIGHTS = [
  [0.9, 5.3, 1.3, "#ffd36f"],
  [1.7, 5.3, 1.0, "#e5636f"],
  [2.4, 5.3, 1.4, "#ffffff"],
  [2.7, 4.6, 1.2, "#ffd36f"],
  [2.7, 3.8, 1.4, "#e5636f"],
  [1.2, 5.0, 2.2, "#e5636f"],
  [2.0, 5.0, 2.4, "#ffd36f"],
  [2.4, 4.4, 2.3, "#ffffff"],
  [1.4, 4.7, 3.1, "#ffd36f"],
  [1.9, 4.7, 2.9, "#e5636f"],
  [2.1, 4.1, 3.0, "#ffffff"],
];

const COUNTER_BULBS = [4.0, 4.8, 5.6, 6.4, 7.2, 8.0, 8.6];
const BULB_COLORS = ["#ffd36f", "#e5636f", "#ffffff", "#7fc4a0"];

const sceneCss = `
.cd-scene {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 44px auto 0;
  pointer-events: none;
  user-select: none;
}
.cd-scene svg {
  display: block;
  width: min(460px, 92%);
  height: auto;
  overflow: visible;
}
.cd-scene-caption {
  margin: 4px 0 0;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: .3px;
  color: #527b9c;
}
.cd-twinkle {
  animation: cd-twinkle 1.8s ease-in-out infinite alternate;
}
.cd-sparkle {
  transform-box: fill-box;
  transform-origin: center;
  animation: cd-sparkle 2.8s ease-in-out infinite;
}
@keyframes cd-twinkle {
  from { opacity: .55; }
  to   { opacity: 1; }
}
@keyframes cd-sparkle {
  0%, 100% { opacity: .2; transform: scale(.7); }
  50%      { opacity: 1;  transform: scale(1.1); }
}
@media (prefers-reduced-motion: reduce) {
  .cd-twinkle, .cd-sparkle { animation: none; }
}
`;

export default function BakeryScene() {
  const [signX, signY] = project(7.2, 4.0, 0.78);
  const [starX, starY] = project(1.6, 4.2, 4.65);

  return (
    <div className="cd-scene" aria-hidden="true">
      <style>{sceneCss}</style>

      <svg viewBox="-86 -46 258 182" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id="cd-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="1.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Everything inside gets a faint outline so the blocks read as voxels */}
        <g stroke="rgba(20,43,69,.2)" strokeWidth=".6" strokeLinejoin="round">
          {/* Snow-covered platform */}
          <Box x={0} y={0} z={-0.7} w={12} d={5.6} h={0.7} c={C.snow} />

          {/* Soft ground shadows */}
          <g fill="#1f4a6e" opacity=".12" stroke="none">
            <polygon points={toPoints(topFace(0, 0.5, 3.7, 3.1, 5.5))} />
            <polygon points={toPoints(topFace(0, 3.8, 9.4, 1.5, 4.9))} />
          </g>

          {/* Small snow blocks */}
          <Box x={0.9} y={0.9} z={0} w={0.9} d={0.9} h={0.7} c={C.snow} />
          <Box x={10.8} y={0.7} z={0} w={0.8} d={0.8} h={0.5} c={C.snow} />

          {/* Christmas tree */}
          <Box x={1.3} y={3.9} z={0} w={0.6} d={0.6} h={0.8} c={C.trunk} />
          <Box x={0.5} y={3.1} z={0.8} w={2.2} d={2.2} h={0.9} c={C.green1} />
          <Box x={0.8} y={3.4} z={1.7} w={1.6} d={1.6} h={0.9} c={C.green2} />
          <Box x={0.5} y={4.8} z={1.7} w={0.3} d={0.5} h={0.12} c={C.snow} />
          <Box x={2.4} y={3.1} z={1.7} w={0.3} d={0.5} h={0.12} c={C.snow} />
          <Box x={1.1} y={3.7} z={2.6} w={1.0} d={1.0} h={0.9} c={C.green3} />
          <Box x={1.25} y={3.85} z={3.5} w={0.7} d={0.7} h={0.7} c={C.green4} />
          <circle cx={starX} cy={starY} r="9" fill="#ffd978" opacity=".35" stroke="none" />
          <g filter="url(#cd-glow)">
            <Box x={1.45} y={4.05} z={4.2} w={0.3} d={0.3} h={0.3} c={C.gold} />
          </g>

          {/* Tree lights */}
          <g stroke="none" filter="url(#cd-glow)">
            {TREE_LIGHTS.map(([x, y, z, color], i) => {
              const [cx, cy] = project(x, y, z);
              return (
                <circle
                  key={i}
                  className="cd-twinkle"
                  cx={cx}
                  cy={cy}
                  r="1.4"
                  fill={color}
                  style={{ animationDelay: `${(i % 5) * 0.35}s` }}
                />
              );
            })}
          </g>

          {/* Wooden bakery counter: body, then overhanging top slab */}
          <Box x={3.8} y={1.5} z={0} w={5} d={2.5} h={1.8} c={C.counter} />
          <Box x={3.6} y={1.3} z={1.8} w={5.4} d={2.9} h={0.4} c={C.slab} />

          {/* Drawer with handle */}
          <polygon points={toPoints(leftFace(4.0, 4.1, 5.6, 0.35, 1.3))} fill="#d3a071" />
          <polygon points={toPoints(leftFace(4.0, 4.6, 5.1, 0.9, 1.0))} fill="#f4d69e" />

          {/* Name plate */}
          <polygon points={toPoints(leftFace(4.0, 5.85, 8.55, 0.55, 1.25))} fill="#fff1d7" />
          <text
            transform={`matrix(1 .5 0 1 ${signX.toFixed(2)} ${signY.toFixed(2)})`}
            textAnchor="middle"
            fontFamily="inherit"
            fontSize="4.2"
            fontWeight="800"
            letterSpacing=".4"
            fill="#835533"
            stroke="none"
          >
            CAKE DESK
          </text>

          {/* Warm bulbs along the counter edge */}
          <g stroke="none" filter="url(#cd-glow)">
            {COUNTER_BULBS.map((x, i) => {
              const [cx, cy] = project(x, 4.2, 1.95);
              return (
                <circle
                  key={x}
                  className="cd-twinkle"
                  cx={cx}
                  cy={cy}
                  r="1.5"
                  fill={BULB_COLORS[i % BULB_COLORS.length]}
                  style={{ animationDelay: `${i * 0.25}s` }}
                />
              );
            })}
          </g>

          {/* Plum cake sitting on the counter top (counter top is at z = 2.2) */}
          <Box x={5.3} y={2.0} z={2.2} w={2.0} d={1.5} h={0.5} c={C.cake} />
          <Box x={5.3} y={2.0} z={2.7} w={2.0} d={1.5} h={0.15} c={C.filling} />
          <Box x={5.3} y={2.0} z={2.85} w={2.0} d={1.5} h={0.35} c={C.cake} />
          <Box x={5.25} y={1.95} z={3.2} w={2.1} d={1.6} h={0.25} c={C.icing} />
          <Box x={5.55} y={2.2} z={3.45} w={0.3} d={0.3} h={0.2} c={C.fruit} />
          <Box x={6.2} y={2.35} z={3.45} w={0.3} d={0.3} h={0.2} c={C.fruit} />
          <Box x={6.8} y={2.15} z={3.45} w={0.3} d={0.3} h={0.2} c={C.fruit} />
          <Box x={5.8} y={2.95} z={3.45} w={0.3} d={0.3} h={0.2} c={C.fruit} />
          <Box x={6.55} y={3.0} z={3.45} w={0.3} d={0.3} h={0.2} c={C.fruit} />

          {/* Christmas cake delivery box */}
          <Box x={9.3} y={3.0} z={0} w={1.4} d={1.3} h={0.75} c={C.kraft} />
          <polygon points={toPoints(leftFace(4.3, 9.85, 10.15, 0, 0.75))} fill={C.ribbon[1]} />
          <Box x={9.25} y={2.95} z={0.75} w={1.5} d={1.4} h={0.25} c={C.lid} />
          <Box x={9.85} y={2.95} z={1.0} w={0.3} d={1.4} h={0.04} c={C.ribbon} />
          <Box x={9.55} y={3.5} z={1.04} w={0.3} d={0.3} h={0.2} c={C.bow} />
          <Box x={10.15} y={3.5} z={1.04} w={0.3} d={0.3} h={0.2} c={C.bow} />
          <Box x={9.85} y={3.52} z={1.04} w={0.3} d={0.26} h={0.26} c={C.ribbon} />
        </g>

        {/* Floating sparkles */}
        <Sparkle cx={-62} cy={-18} s={4.5} delay={0} />
        <Sparkle cx={118} cy={-6} s={5.5} delay={0.9} />
        <Sparkle cx={150} cy={44} s={3.5} delay={1.6} />
        <Sparkle cx={34} cy={-30} s={3.5} delay={1.2} />
      </svg>

      <p className="cd-scene-caption">Fresh orders, warm moments.</p>
    </div>
  );
}