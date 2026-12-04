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


def chaikin(points, iterations=1):
    """Corner cutting: rounds the pixel staircase without inflating points much."""
    result = list(points)
    for _ in range(iterations):
        smoothed = []
        count = len(result)
        for index in range(count):
            x0, y0 = result[index]
            x1, y1 = result[(index + 1) % count]
            smoothed.append((x0 * 0.75 + x1 * 0.25, y0 * 0.75 + y1 * 0.25))
            smoothed.append((x0 * 0.25 + x1 * 0.75, y0 * 0.25 + y1 * 0.75))
        result = smoothed
    return result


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
        points = simplify(contour, epsilon)
        if len(points) < 3:
            continue
        # Smoothing a near-rectangular contour (page-sized areas, simple boxes)
        # would chamfer its corners, so only round shapes with enough points.
        if len(points) > 8 and area < WIDTH * HEIGHT * 0.25:
            points = chaikin(points, 1)
        regions.append({"area": area, "path": polygon_path(points)})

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
