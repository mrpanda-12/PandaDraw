#!/usr/bin/env python3
"""Trace a line-art raster into a PandaDraw document.

    python3 scripts/trace-template.py page.jpg out.json [--eps 1.4]

White areas become fillable regions (paint order: largest first), ink strokes
become filled outlines using the even-odd rule so holes (the inside of every
closed line) stay open. The app draws outlines above paint, so the template
looks exactly like the source before anything is coloured.
"""
import json
import sys

import cv2
import numpy as np

WIDTH, HEIGHT = 1200, 800
MIN_REGION_AREA = 55.0
MIN_INK_AREA = 14.0

# Large solid black areas (a penguin's back, a panda's arms) are pre-coloured
# pages, which is useless for a coloring app. They are hollowed out into a bold
# outline with white inside. Small black details (eyes, pupils, noses) are left
# alone: their cores are far smaller than this.
HOLLOW_MIN_AREA = 8000
HOLLOW_MIN_RADIUS = 22.0
HOLLOW_RIM = 12.0


def fmt(value):
    return f"{value:.1f}".rstrip("0").rstrip(".")


def polygon_path(points, close=True):
    if len(points) == 0:
        return ""
    parts = []
    for index, (x, y) in enumerate(points):
        parts.append(("M" if index == 0 else "L") + f" {fmt(x)} {fmt(y)}")
    return " ".join(parts) + (" Z" if close else "")


def simplify(contour, epsilon):
    approx = cv2.approxPolyDP(contour.astype(np.float32), epsilon, True)
    return [tuple(point[0]) for point in approx]


def hollow_solid_ink(ink):
    """Replace thick black fills with a bold outline and a white interior."""
    dist = cv2.distanceTransform((ink > 0).astype(np.uint8), cv2.DIST_L2, 5)
    core = (dist > HOLLOW_RIM).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(core, 8)
    hollowed = 0
    for index in range(1, count):
        if stats[index, cv2.CC_STAT_AREA] < HOLLOW_MIN_AREA:
            continue
        if float(dist[labels == index].max()) < HOLLOW_MIN_RADIUS:
            continue
        ink[labels == index] = 0
        hollowed += 1
    return hollowed


def pocket_regions(paper):
    """Find leaked shapes that should be their own fillable region.

    Line art often leaves a tiny gap where a contour should close (a trunk
    meeting the ground, a belly meeting a body). The white inside then joins
    the sky into one region, so tapping it floods the whole page and the shape
    can never be coloured.

    Only paper areas that reach the page edge (sky, ground) are inspected.
    Eroding one separates the peninsulas hanging off it; growing every piece
    back to its nearest seed gives each leaked shape a region cut at the gap,
    where the line is already broken. The original region is kept and these are
    added on top of it, so a bug here can never lose a fillable area.
    """
    count, labels, stats, _ = cv2.connectedComponentsWithStats(paper, 8)
    if count <= 1:
        return []

    pockets = []
    kernel = np.ones((21, 21), np.uint8)
    for component in range(1, count):
        if stats[component, cv2.CC_STAT_AREA] < 4000:
            continue
        mask = (labels == component).astype(np.uint8)
        seeds = cv2.erode(mask, kernel)
        seed_count, seed_labels, seed_stats, _ = cv2.connectedComponentsWithStats(
            seeds, 8
        )
        kept = [
            index
            for index in range(1, seed_count)
            if seed_stats[index, cv2.CC_STAT_AREA] >= 800
        ]
        if len(kept) <= 1:
            continue

        border = []
        inner = []
        for index in kept:
            ys, xs = np.nonzero(seed_labels == index)
            on_border = (
                xs.min() == 0
                or ys.min() == 0
                or xs.max() == WIDTH - 1
                or ys.max() == HEIGHT - 1
            )
            (border if on_border else inner).append(index)
        if not border or not inner:
            continue

        seed_mask = np.zeros_like(mask)
        for index in kept:
            seed_mask[seed_labels == index] = 1
        _, distance_labels = cv2.distanceTransformWithLabels(
            (seed_mask == 0).astype(np.uint8) * 255,
            cv2.DIST_L2,
            5,
            labelType=cv2.DIST_LABEL_CCOMP,
        )
        lookup = np.zeros(int(distance_labels.max()) + 1, np.int32)
        for index in kept:
            ys, xs = np.nonzero(seed_labels == index)
            lookup[distance_labels[ys[0], xs[0]]] = index
        basins = lookup[distance_labels] * mask
        for index in inner:
            pockets.append((basins == index).astype(np.uint8))
    return pockets


def crop_frame(image):
    """Cut away the drawn border frame and its outer margin, if present."""
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    ink = gray < 150
    height, width = ink.shape
    rows = ink.sum(axis=1) > width * 0.6
    cols = ink.sum(axis=0) > height * 0.6
    if not rows.any() or not cols.any():
        return image

    top = int(np.argmax(rows))
    bottom = height - 1 - int(np.argmax(rows[::-1]))
    left = int(np.argmax(cols))
    right = width - 1 - int(np.argmax(cols[::-1]))

    # Only accept the border when the lines really sit at the page edges.
    if (
        top > height * 0.18
        or bottom < height * 0.82
        or left > width * 0.18
        or right < width * 0.82
    ):
        return image

    # The frame line is several pixels thick; start after the whole run.
    while bottom - top > 40 and rows[top + 1]:
        top += 1
    while bottom - top > 40 and rows[bottom - 1]:
        bottom -= 1
    while right - left > 40 and cols[left + 1]:
        left += 1
    while right - left > 40 and cols[right - 1]:
        right -= 1

    if right - left < width * 0.5 or bottom - top < height * 0.5:
        return image
    return image[top + 1 : bottom, left + 1 : right]


def trace(image_path, epsilon):
    image = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if image is None:
        raise SystemExit(f"cannot read {image_path}")
    image = crop_frame(image)
    image = cv2.resize(image, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    gray = cv2.GaussianBlur(gray, (3, 3), 0)

    # Ink = dark pixels. Closing bridges one-pixel gaps so regions stay sealed.
    ink = (gray < 150).astype(np.uint8) * 255
    ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    hollowed = hollow_solid_ink(ink)
    paper = cv2.bitwise_not(ink)

    # --- fill regions: every white connected area -------------------------
    contours, hierarchy = cv2.findContours(
        paper, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE
    )
    hierarchy = hierarchy[0] if hierarchy is not None else []
    regions = []
    for index, contour in enumerate(contours):
        if hierarchy[index][3] != -1:
            continue  # a hole in another white area, not its own region
        area = abs(cv2.contourArea(contour))
        if area < MIN_REGION_AREA:
            continue
        # No corner cutting here: smoothing pulls the region inside the ink and
        # leaves a white ring around every filled shape. The outline covers the
        # pixel staircase anyway.
        points = simplify(contour, epsilon)
        if len(points) < 3:
            continue
        regions.append({"area": area, "path": polygon_path(points)})

    # Leaked shapes get their own small regions *on top of* the background they
    # were merged with. Painting/hit-testing order is by region order (largest
    # first), so the background stays intact and the pocket still wins a tap.
    pockets = pocket_regions(paper)
    for mask in pockets:
        piece_contours, _ = cv2.findContours(
            mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        path_parts = []
        piece_area = 0.0
        for piece in piece_contours:
            area = abs(cv2.contourArea(piece))
            if area < MIN_REGION_AREA:
                continue
            points = simplify(piece, epsilon)
            if len(points) >= 3:
                path_parts.append(polygon_path(points))
                piece_area += area
        if path_parts:
            regions.append({"area": piece_area, "path": " ".join(path_parts)})
    pocket_count = len(pockets)

    # Largest first: containers are painted before anything nested inside them.
    regions.sort(key=lambda item: item["area"], reverse=True)
    # Hard cap: the document format allows 400 regions; dropping the smallest
    # specks only leaves a few tiny paper details, never a broken fill.
    regions = regions[:380]
    for number, region in enumerate(regions, start=1):
        region["id"] = f"area-{number}"

    # --- outlines: ink components with their holes ------------------------
    ink_contours, ink_hierarchy = cv2.findContours(
        ink, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE
    )
    ink_hierarchy = ink_hierarchy[0] if ink_hierarchy is not None else []
    children = {}
    for index, entry in enumerate(ink_hierarchy):
        parent = entry[3]
        if parent != -1:
            children.setdefault(parent, []).append(index)

    outlines = []
    for index, contour in enumerate(ink_contours):
        if ink_hierarchy[index][3] != -1:
            continue
        area = abs(cv2.contourArea(contour))
        if area < MIN_INK_AREA:
            continue
        pieces = [contour] + [ink_contours[child] for child in children.get(index, [])]
        path_parts = []
        for piece in pieces:
            if abs(cv2.contourArea(piece)) < MIN_INK_AREA:
                continue
            points = simplify(piece, epsilon * 0.8)
            if len(points) >= 3:
                path_parts.append(polygon_path(points))
        if not path_parts:
            continue
        outlines.append({"area": area, "path": " ".join(path_parts)})

    outlines.sort(key=lambda item: item["area"], reverse=True)

    return {
        "width": WIDTH,
        "height": HEIGHT,
        "regions": [{"id": item["id"], "path": item["path"]} for item in regions],
        "outlines": outlines,
        "stats": {
            "regions": len(regions),
            "outlines": len(outlines),
            "hollowed": hollowed,
            "pockets": pocket_count,
            "pathChars": sum(len(item["path"]) for item in regions)
            + sum(len(item["path"]) for item in outlines),
        },
    }


def main():
    if len(sys.argv) < 3:
        raise SystemExit("usage: trace-template.py image out.json [epsilon]")
    epsilon = float(sys.argv[3]) if len(sys.argv) > 3 else 1.2
    document = trace(sys.argv[1], epsilon)
    with open(sys.argv[2], "w", encoding="utf-8") as handle:
        json.dump(document, handle)
    print(json.dumps(document["stats"]))


if __name__ == "__main__":
    main()
