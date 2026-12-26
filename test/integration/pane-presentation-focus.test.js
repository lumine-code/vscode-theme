const { it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describeWithDocumentFocus("VS Code pane presentation focus markers", () => {
  let presentation, bar;

  beforeEach(async () => {
    lumine.config.set("core.destroyEmptyPanes", false);
    lumine.config.set("theme.accentSource", "theme");
    attachToDOM(lumine.workspace.getElement());
    await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
  });

  afterEach(async () => {
    presentation?.dispose();
    presentation = null;
    bar?.remove();
    for (const mode of ["day", "night"])
      await lumine.packages.deactivatePackage(`vscode-${mode}-ui`);
    await lumine.packages.deactivatePackage("vscode-theme");
  });

  for (const mode of ["day", "night"]) {
    it(`keeps the active accent while the live pane moves into its presentation in ${mode}`, async () => {
      await lumine.packages.activatePackage(`vscode-${mode}-ui`);
      const container = lumine.workspace.getMainWindow().getEditorContainer();
      const pane = container.getActivePane();
      pane.splitRight({ activate: false });
      const input = document.createElement("input");
      input.canCopy = () => false;
      input.getAllowedLocations = () => ["center"];
      pane.activateItem(input, { activatePane: true });
      bar = document.createElement("ul");
      bar.className = "tab-bar";
      bar.setAttribute("location", "center");
      bar.innerHTML = '<li class="tab active"><span class="title">Document</span></li>';
      pane.getElement().insertBefore(bar, pane.getElement().firstChild);
      input.focus();
      const tab = bar.querySelector(".tab.active");
      const probe = document.createElement("span");
      probe.style.color = "var(--accent-indicator-color)";
      bar.appendChild(probe);
      const accent = getComputedStyle(probe).color;
      probe.style.color = "var(--pane-active-indicator-color)";
      const neutral = getComputedStyle(probe).color;
      probe.remove();
      const assertMarker = () => {
        const marker = getComputedStyle(tab, "::before");
        assert.equal(marker.content, '""');
        assert.equal(marker.height, "1px");
        assert.equal(marker.backgroundColor, accent);
      };
      assertMarker();

      presentation = container.presentPane(pane);

      assert.equal(document.activeElement, input);
      assertMarker();
      const wasBlurred = document.body.classList.contains("is-blurred");
      document.body.classList.add("is-blurred");
      try {
        assert.equal(document.activeElement, input);
        assert.equal(pane.getElement().classList.contains("active"), true);
        assert.equal(getComputedStyle(tab, "::before").backgroundColor, neutral);
      } finally {
        document.body.classList.toggle("is-blurred", wasBlurred);
      }
      assertMarker();
      presentation.dispose();
      assertMarker();
    });
  }
});
