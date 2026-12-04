import { documentToXml } from "../format/serialize";
import type { DrawingDocument } from "../format/types";
import type { CatalogTemplate } from "./types";

function circlePath(cx: number, cy: number, radius: number): string {
  return [
    `M ${cx - radius} ${cy}`,
    `a ${radius} ${radius} 0 1 0 ${radius * 2} 0`,
    `a ${radius} ${radius} 0 1 0 ${-radius * 2} 0 Z`,
  ].join(" ");
}

function rectPath(x: number, y: number, width: number, height: number): string {
  return `M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`;
}

function polygonPath(points: Array<[number, number]>): string {
  return `M ${points.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`;
}

const sunrise: DrawingDocument = {
  version: 1,
  width: 1200,
  height: 800,
  background: "#ffffff",
  regions: [
    { id: "sky", name: "Sky", fillable: true, path: rectPath(0, 0, 1200, 620) },
    {
      id: "water",
      name: "Water",
      fillable: true,
      path: rectPath(0, 620, 1200, 180),
    },
    {
      id: "hill",
      name: "Hill",
      fillable: true,
      path: "M 0 560 C 200 430 380 400 560 520 C 720 620 900 500 1200 470 L 1200 620 L 0 620 Z",
    },
    { id: "sun", name: "Sun", fillable: true, path: circlePath(920, 230, 110) },
  ],
  outlines: [
    { path: circlePath(920, 230, 110), stroke: "#334155", width: 6 },
    { path: "M 0 620 H 1200", stroke: "#334155", width: 6 },
    {
      path: "M 0 560 C 200 430 380 400 560 520 C 720 620 900 500 1200 470",
      stroke: "#334155",
      width: 6,
    },
    {
      path: "M 140 680 H 280 M 360 720 H 540 M 700 690 H 880 M 940 745 H 1080",
      stroke: "#64748b",
      width: 5,
    },
  ],
};

const rocket: DrawingDocument = {
  version: 1,
  width: 1200,
  height: 800,
  background: "#ffffff",
  regions: [
    {
      id: "body",
      name: "Hull",
      fillable: true,
      path: "M 600 120 C 690 220 715 400 700 570 L 500 570 C 485 400 510 220 600 120 Z",
    },
    {
      id: "fin-left",
      name: "Left fin",
      fillable: true,
      path: polygonPath([
        [505, 415],
        [365, 615],
        [505, 600],
      ]),
    },
    {
      id: "fin-right",
      name: "Right fin",
      fillable: true,
      path: polygonPath([
        [695, 415],
        [835, 615],
        [695, 600],
      ]),
    },
    {
      id: "flame",
      name: "Flame",
      fillable: true,
      path: polygonPath([
        [545, 585],
        [600, 735],
        [655, 585],
      ]),
    },
    { id: "window", name: "Window", fillable: true, path: circlePath(600, 310, 62) },
    { id: "star-a", name: "Star", fillable: true, path: circlePath(280, 170, 26) },
    { id: "star-b", name: "Star", fillable: true, path: circlePath(955, 235, 18) },
    { id: "star-c", name: "Star", fillable: true, path: circlePath(870, 90, 12) },
  ],
  outlines: [
    {
      path: "M 600 120 C 690 220 715 400 700 570 L 500 570 C 485 400 510 220 600 120 Z",
      stroke: "#1f2937",
      width: 7,
    },
    { path: "M 512 470 H 688", stroke: "#1f2937", width: 6 },
    { path: circlePath(600, 310, 62), stroke: "#1f2937", width: 7 },
    {
      path: polygonPath([
        [505, 415],
        [365, 615],
        [505, 600],
      ]),
      stroke: "#1f2937",
      width: 7,
    },
    {
      path: polygonPath([
        [695, 415],
        [835, 615],
        [695, 600],
      ]),
      stroke: "#1f2937",
      width: 7,
    },
    {
      path: polygonPath([
        [545, 585],
        [600, 735],
        [655, 585],
      ]),
      stroke: "#1f2937",
      width: 7,
    },
    { path: circlePath(280, 170, 26), stroke: "#1f2937", width: 5 },
    { path: circlePath(955, 235, 18), stroke: "#1f2937", width: 5 },
    { path: circlePath(870, 90, 12), stroke: "#1f2937", width: 5 },
  ],
};

const cat: DrawingDocument = {
  version: 1,
  width: 1200,
  height: 800,
  background: "#ffffff",
  regions: [
    {
      id: "body",
      name: "Body",
      fillable: true,
      path: "M 410 410 C 370 560 410 700 600 700 C 790 700 830 560 790 410 Z",
    },
    {
      id: "tail",
      name: "Tail",
      fillable: true,
      path: "M 760 600 C 950 620 1000 470 905 420 C 870 402 845 435 868 468 C 910 520 885 560 800 555 Z",
    },
    { id: "head", name: "Head", fillable: true, path: circlePath(600, 320, 190) },
    {
      id: "ear-left",
      name: "Ear",
      fillable: true,
      path: polygonPath([
        [480, 195],
        [435, 65],
        [580, 140],
      ]),
    },
    {
      id: "ear-right",
      name: "Ear",
      fillable: true,
      path: polygonPath([
        [720, 195],
        [765, 65],
        [620, 140],
      ]),
    },
    { id: "eye-left", fillable: false, path: circlePath(535, 315, 25) },
    { id: "eye-right", fillable: false, path: circlePath(665, 315, 25) },
    {
      id: "nose",
      fillable: false,
      path: polygonPath([
        [582, 382],
        [618, 382],
        [600, 405],
      ]),
    },
  ],
  outlines: [
    {
      path: "M 410 410 C 370 560 410 700 600 700 C 790 700 830 560 790 410 Z",
      stroke: "#1f2937",
      width: 7,
    },
    {
      path: "M 760 600 C 950 620 1000 470 905 420 C 870 402 845 435 868 468 C 910 520 885 560 800 555",
      stroke: "#1f2937",
      width: 7,
    },
    { path: circlePath(600, 320, 190), stroke: "#1f2937", width: 7 },
    {
      path: "M 480 195 L 435 65 L 580 140",
      stroke: "#1f2937",
      width: 7,
    },
    {
      path: "M 720 195 L 765 65 L 620 140",
      stroke: "#1f2937",
      width: 7,
    },
    { path: circlePath(535, 315, 25), stroke: "#1f2937", width: 6 },
    { path: circlePath(665, 315, 25), stroke: "#1f2937", width: 6 },
    {
      path: polygonPath([
        [582, 382],
        [618, 382],
        [600, 405],
      ]),
      stroke: "#1f2937",
      width: 6,
    },
    {
      path: "M 540 370 L 420 350 M 540 392 L 425 400 M 660 370 L 780 350 M 660 392 L 775 400",
      stroke: "#64748b",
      width: 4,
    },
    { path: "M 600 405 C 588 424 572 428 560 418 M 600 405 C 612 424 628 428 640 418", stroke: "#1f2937", width: 4 },
  ],
};

function starterEntry(
  id: string,
  title: string,
  titleDe: string,
  tags: string[],
  createdAt: string,
  document: DrawingDocument,
): CatalogTemplate {
  return {
    id,
    title,
    titleDe,
    file: `starter/${id}.pdt`,
    tags,
    createdAt,
    source: "starter",
    documentXml: documentToXml(document),
  };
}

/** Always available, even on a cold first run with no connection. */
export const STARTER_TEMPLATES: CatalogTemplate[] = [
  starterEntry(
    "sunrise",
    "Sunrise",
    "Sonnenaufgang",
    ["nature", "easy"],
    "2026-11-20T10:00:00Z",
    sunrise,
  ),
  starterEntry(
    "cat-nap",
    "Cat Nap",
    "Katzenpause",
    ["animals", "easy"],
    "2026-11-28T10:00:00Z",
    cat,
  ),
  starterEntry(
    "rocket",
    "Rocket",
    "Rakete",
    ["space", "detailed"],
    "2026-12-03T18:00:00Z",
    rocket,
  ),
];
