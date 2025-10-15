document.addEventListener("DOMContentLoaded", () => {
  const timelineContainer = document.getElementById("timeline-container");
  const timelineSVG = document.getElementById("timeline-svg");
  let pathElement, flowDot;
  let lineX; // X-coordinate for the straight line
  // Configurable padding (in pixels) to extend the straight line beyond
  // the first and last entry. Increase these values to make the line longer.
  const LINE_PADDING_TOP = 0;
  const LINE_PADDING_BOTTOM = 0;

  /**
   * Creates an SVG element.
   * @param {string} tagName - The SVG tag name (e.g., 'path', 'circle').
   * @param {object} attributes - Object of attributes to set.
   * @returns {SVGElement} The created SVG element.
   */
  function createSVGElement(tagName, attributes) {
    const element = document.createElementNS(
      "http://www.w3.org/2000/svg",
      tagName
    );
    for (const key in attributes) {
      element.setAttribute(key, attributes[key]);
    }
    return element;
  }

  /**
   * Calculates the path data for a single straight vertical line.
   * @param {HTMLElement[]} entries - Array of timeline entry DOM elements.
   * @returns {string} The SVG path data string.
   */
  function calculateStraightPath(entries) {
    if (entries.length === 0) return "";

    // Determine line X position based on screen size (50% for desktop, fixed offset for mobile)
    const isMobile = window.matchMedia("(max-width: 768px)").matches;

    if (isMobile) {
      // If mobile, the line is fixed at 25px (matches the SVG left: 20px + line thickness)
      lineX = 25;
    } else {
      // If desktop, the line is centered in the SVG view (50% of the timeline wrapper width)
      // The SVG itself is centered in the wrapper via CSS, so 50% of the SVG width is correct.
      lineX = timelineSVG.clientWidth / 2;
    }

    // Get the Y coordinates of the first and last block's center points
    const firstRect = entries[0].getBoundingClientRect();
    const lastRect = entries[entries.length - 1].getBoundingClientRect();

    // Y coordinates relative to the top of the SVG (which starts at the top of the timeline wrapper)
    const startY =
      firstRect.top +
      firstRect.height / 2 +
      window.scrollY -
      timelineContainer.offsetTop;
    const endY =
      lastRect.top +
      lastRect.height / 2 +
      window.scrollY -
      timelineContainer.offsetTop;

    // Apply configurable padding to extend the line beyond the first/last entries
    let paddedStartY = startY - LINE_PADDING_TOP;
    let paddedEndY = endY + LINE_PADDING_BOTTOM;

    // Clamp padded values so they stay within the SVG vertical bounds
    const svgHeight = timelineSVG.clientHeight;
    if (paddedStartY < 0) paddedStartY = 0;
    if (paddedEndY > svgHeight) paddedEndY = svgHeight;

    return `M ${lineX} ${paddedStartY} L ${lineX} ${paddedEndY}`;

    return `M ${lineX} ${startY} L ${lineX} ${endY}`;
  }

  /**
   * Draws or redraws the SVG path and initializes the glow animation.
   */
  function drawTimeline() {
    const entries = Array.from(
      timelineContainer.querySelectorAll(".timeline-entry")
    );

    // Sort entries by data-date attribute (newest first for top-to-bottom flow)
    entries.sort((a, b) => new Date(b.dataset.date) - new Date(a.dataset.date));

    // 1. Update SVG size
    // Add vertical space so the padded line fits inside the SVG
    const extraHeight = LINE_PADDING_TOP + LINE_PADDING_BOTTOM + 40;
    timelineSVG.style.height = `${
      timelineContainer.offsetHeight + extraHeight
    }px`;
    timelineSVG.setAttribute(
      "viewBox",
      `0 0 ${timelineSVG.clientWidth} ${timelineSVG.clientHeight}`
    );

    // 2. Calculate and update the straight path
    const pathData = calculateStraightPath(entries);

    if (!pathElement) {
      pathElement = createSVGElement("path", {
        id: "timeline-path",
        d: pathData,
      });
      timelineSVG.appendChild(pathElement);
    } else {
      pathElement.setAttribute("d", pathData);
    }

    // 3. Initialize or reposition the flow dot
    if (!flowDot) {
      flowDot = createSVGElement("circle", {
        id: "flow-dot",
        r: "8",
        cx: lineX, // Set X once here
        cy: "0",
      });
      timelineSVG.appendChild(flowDot);
      animateFlowDot();
    } else {
      // Reposition dot horizontally on resize
      flowDot.setAttribute("cx", lineX);
      flowDot.setAttribute(
        "r",
        getComputedStyle(document.documentElement)
          .getPropertyValue("--dot-size")
          .trim()
          .replace("px", "") / 2
      );
    }

    // 4. Draw marker dots on the line where it connects to the blocks
    drawConnectionDots(entries);
  }

  /**
   * Draws static dots at the center-point connections.
   */
  function drawConnectionDots(entries) {
    // Remove old dots before drawing new ones
    timelineSVG
      .querySelectorAll(".connection-dot")
      .forEach((dot) => dot.remove());

    const markerSize = getComputedStyle(document.documentElement)
      .getPropertyValue("--dot-size")
      .trim()
      .replace("px", "");
    const achievementMarkerSize = parseInt(markerSize) + 4;

    entries.forEach((entry) => {
      const rect = entry.getBoundingClientRect();
      // Y coordinate relative to the SVG top
      const dotY =
        rect.top +
        rect.height / 2 +
        window.scrollY -
        timelineContainer.offsetTop;

      const isAchievement = entry.classList.contains("achievement-entry");

      const dot = createSVGElement("circle", {
        class: "connection-dot",
        r: isAchievement ? achievementMarkerSize / 2 : markerSize / 2,
        cx: lineX,
        cy: dotY,
        fill: isAchievement ? "var(--success-color)" : "var(--primary-color)",
        stroke: "var(--bg-color)",
        "stroke-width": "4",
      });
      timelineSVG.appendChild(dot);
    });
  }

  /**
   * Animates the glowing dot along the SVG path.
   */
  function animateFlowDot() {
    if (!pathElement || !flowDot) return;

    const pathLength = pathElement.getTotalLength();
    const animationDuration = 20000;
    let startTime;

    function animate(currentTime) {
      if (!startTime) startTime = currentTime;
      const progress = (currentTime - startTime) % animationDuration;
      const distance = (progress / animationDuration) * pathLength;

      // Since the line is straight, we only need the Y coordinate
      const point = pathElement.getPointAtLength(distance);
      flowDot.setAttribute("cy", point.y);

      // Logic to change glow color based on proximity to an achievement (kept from previous version)
      let closestEntry = null;
      let minDistance = Infinity;

      // Map the current SVG Y position to the window scroll-adjusted Y position
      const flowDotDocumentY = point.y + timelineContainer.offsetTop;

      const entries = Array.from(document.querySelectorAll(".timeline-entry"));
      entries.forEach((entry) => {
        const rect = entry.getBoundingClientRect();
        const entryCenterY = rect.top + rect.height / 2 + window.scrollY;

        const dist = Math.abs(entryCenterY - flowDotDocumentY);

        if (dist < minDistance) {
          minDistance = dist;
          closestEntry = entry;
        }
      });

      const activationDistance = 100;
      if (minDistance < activationDistance && closestEntry) {
        if (closestEntry.classList.contains("achievement-entry")) {
          flowDot.style.fill = "var(--achievement-glow-color)";
          flowDot.style.filter =
            "drop-shadow(0 0 5px var(--achievement-glow-color)) drop-shadow(0 0 10px var(--achievement-glow-color))";
        } else {
          flowDot.style.fill = "var(--glow-color)";
          flowDot.style.filter =
            "drop-shadow(0 0 5px var(--glow-color)) drop-shadow(0 0 10px var(--glow-color))";
        }
      } else {
        flowDot.style.fill = "var(--glow-color)";
        flowDot.style.filter =
          "drop-shadow(0 0 5px var(--glow-color)) drop-shadow(0 0 10px var(--glow-color))";
      }

      requestAnimationFrame(animate);
    }

    requestAnimationFrame(animate);
  }

  // Initial draw and redraw on resize
  drawTimeline();
  window.addEventListener("resize", drawTimeline);
});
