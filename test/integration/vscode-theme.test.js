const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const reference = require("../../spec/fixtures/vscode-reference.json");
const packageRoot = path.resolve(__dirname, "../..");
const themeNames = ["day", "night"].flatMap((mode) => [
  `vscode-${mode}-ui`,
  `vscode-${mode}-syntax`,
]);

function color(value) {
  const probe = document.createElement("span");
  probe.style.color = value;
  document.body.appendChild(probe);
  const result = getComputedStyle(probe).color;
  probe.remove();
  return result;
}
async function setMode(mode) {
  lumine.config.set("theme.mode", mode === "day" ? "light" : "dark");
  await lumine.themes.activateThemes();
}
async function loadAlternate() {
  const fixtures = path.join(lumine.application.getResourcePath(), "spec", "fixtures", "packages");
  for (const name of ["theme-modern-ui", "theme-modern-syntax"])
    await lumine.packages.activatePackage(path.join(fixtures, name));
  return ["theme-modern-ui", "theme-modern-syntax"];
}

describe("vscode-theme against the frozen VS Code Modern reference", () => {
  let disposables;
  beforeEach(async () => {
    disposables = [];
    attachToDOM(lumine.views.getView(lumine.workspace));
    lumine.config.transact(() => {
      lumine.config.set("theme.accentSource", "theme");
      lumine.config.set("theme.light", ["vscode-day-ui", "vscode-day-syntax"]);
      lumine.config.set("theme.dark", ["vscode-night-ui", "vscode-night-syntax"]);
    });
    await lumine.packages.activatePackage(packageRoot);
  });
  afterEach(async () => {
    for (const disposable of disposables.reverse()) {
      if (typeof disposable.destroy === "function") await disposable.destroy();
      else disposable.dispose();
    }
    lumine.config.set("theme.accentSource", "theme");
    lumine.themes.systemAccentColor = null;
    lumine.themes.applyAccentColor();
    await lumine.themes.deactivateThemes();
    for (const name of [
      "theme-selector",
      "command-palette",
      "status-bar",
      "tabs",
      ...themeNames,
      "vscode-theme",
      "theme-modern-ui",
      "theme-modern-syntax",
    ])
      await lumine.packages.deactivatePackage(name);
  });

  it("gives shared dock close buttons the normal tab close surface and glyph size", async () => {
    for (const mode of ["day", "night"]) {
      await setMode(mode);
      const fixture = document.createElement("div");
      fixture.style.cssText = "font-size:12px;--ui-font-size:12px";
      fixture.innerHTML =
        '<ul class="tab-bar"><li class="tab active"><span class="close-icon"></span></li></ul><button class="dock-tab-close" style="font: inherit"><span class="close-icon"></span></button>';
      attachToDOM(fixture);
      try {
        const normal = fixture.querySelector(".tab .close-icon");
        const shared = fixture.querySelector(".dock-tab-close > .close-icon");
        for (const property of [
          "width",
          "height",
          "fontSize",
          "lineHeight",
          "borderRadius",
          "color",
        ]) {
          assert.equal(
            getComputedStyle(shared)[property],
            getComputedStyle(normal)[property],
            `${mode} ${property}`,
          );
        }
        assert.equal(getComputedStyle(shared).width, "20px");
        assert.equal(
          getComputedStyle(shared, "::before").fontSize,
          getComputedStyle(normal, "::before").fontSize,
        );
        assert.equal(getComputedStyle(shared, "::before").fontSize, "12px");
      } finally {
        fixture.remove();
      }
    }
  });

  it("registers both pairs and loads only its own theme styles", async () => {
    const pack = lumine.themes.getThemePacks().find(({ name }) => name === "VS Code Modern");
    assert.deepEqual(pack.light, ["vscode-day-ui", "vscode-day-syntax"]);
    assert.deepEqual(pack.dark, ["vscode-night-ui", "vscode-night-syntax"]);
    for (const mode of ["day", "night"]) {
      await setMode(mode);
      for (const name of [`vscode-${mode}-ui`, `vscode-${mode}-syntax`]) {
        const paths = lumine.packages.getLoadedPackage(name).getStylesheetPaths();
        assert.ok(paths.length > 0);
        for (const p of paths) {
          assert.equal(path.relative(packageRoot, p).startsWith(".."), false);
          assert.notEqual(lumine.themes.stylesheetElementForId(p), null);
        }
      }
    }
    assert.equal(lumine.packages.getLoadedPackage("one-theme"), undefined);
  });

  for (const mode of ["day", "night"])
    describe(mode, () => {
      const expected = reference.modes[mode].colors;
      beforeEach(async () => {
        await setMode(mode);
      });
      it("shares the neutral checkbox palette with menus while radio choices retain the accent", () => {
        const fixture = document.createElement("div");
        fixture.innerHTML =
          '<input type="checkbox" class="input-checkbox"><span class="choice-control" aria-hidden="true" data-checked="false"></span><input type="radio" class="input-radio" checked><span class="choice-control choice-control-radio" aria-hidden="true" data-checked="true"></span>';
        attachToDOM(fixture);
        try {
          const [checkbox, indicator, radio, radioIndicator] = fixture.children;
          const background = color("var(--vscode-checkbox-background)");
          const border = color("var(--choice-control-border-color)");
          const mark = color("var(--text-color)");
          for (const state of ["off", "on", "mixed"]) {
            checkbox.checked = state === "on";
            checkbox.indeterminate = state === "mixed";
            indicator.dataset.checked = state === "off" ? "false" : state === "on" ? "true" : state;
            for (const control of [checkbox, indicator]) {
              const style = getComputedStyle(control);
              assert.equal(style.backgroundColor, background, `${state} background`);
              assert.equal(style.borderTopColor, border, `${state} border`);
              assert.equal(style.borderTopWidth, "1px", `${state} border width`);
              for (const pseudo of ["::before", "::after"]) {
                assert.equal(
                  getComputedStyle(control, pseudo).backgroundColor,
                  mark,
                  `${state} ${pseudo} mark`,
                );
              }
            }
          }
          assert.equal(
            getComputedStyle(indicator).borderRadius,
            getComputedStyle(checkbox).borderRadius,
          );
          for (const control of [radio, radioIndicator]) {
            assert.equal(
              getComputedStyle(control).backgroundColor,
              color("var(--accent-indicator-color)"),
            );
            assert.equal(
              getComputedStyle(control, "::before").backgroundColor,
              color("var(--accent-indicator-text-color)"),
            );
          }

          // Text-field borders are intentionally subtle. Choice borders must
          // still identify an unchecked box on both input and menu surfaces.
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const context = canvas.getContext("2d");
          const luminance = (value) => {
            context.fillStyle = value;
            context.fillRect(0, 0, 1, 1);
            const channels = context.getImageData(0, 0, 1, 1).data;
            return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
              const channel = channels[index] / 255;
              const linear =
                channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
              return sum + weight * linear;
            }, 0);
          };
          for (const surface of [background, color("var(--vscode-menu-background)")]) {
            const levels = [luminance(border), luminance(surface)].sort((a, b) => a - b);
            assert.ok(
              (levels[1] + 0.05) / (levels[0] + 0.05) >= 3,
              `checkbox border against ${surface}`,
            );
          }
          assert.notEqual(border, color("var(--input-border-color)"));
        } finally {
          fixture.remove();
        }
      });

      it("uses reference editor, tab and status-bar surfaces and heights", async () => {
        const statusPackage = await lumine.packages.activatePackage("status-bar");
        await lumine.packages.activatePackage("tabs");
        const editor = await lumine.workspace.open();
        disposables.push(editor);
        const element = lumine.views.getView(editor);
        element.focus();
        const status = statusPackage.mainModule.statusBar.element;
        const tab = lumine.workspace.getActivePane().getElement().querySelector(".tab.active");
        assert.equal(
          getComputedStyle(element).backgroundColor,
          color(expected["editor.background"]),
        );
        assert.equal(getComputedStyle(element).color, color(expected["editor.foreground"]));
        assert.equal(getComputedStyle(tab).height, `${reference.geometry.tabHeight}px`);
        assert.equal(
          getComputedStyle(tab).backgroundColor,
          color(expected["tab.activeBackground"]),
        );
        assert.equal(getComputedStyle(tab).color, color(expected["tab.activeForeground"]));
        assert.equal(getComputedStyle(status).height, `${reference.geometry.statusbarHeight}px`);
        assert.equal(
          getComputedStyle(status).backgroundColor,
          color(expected["statusBar.background"]),
        );
        assert.equal(getComputedStyle(status).color, color(expected["statusBar.foreground"]));
      });
      it("uses the quick-input surface, compact rows and input focus in a real picker", async () => {
        const host = lumine.workspace.addSelectList({
          items: ["Open File"],
          renderItem: (item) => {
            const row = document.createElement("li");
            row.textContent = item;
            return row;
          },
        });
        disposables.push(host);
        await host.show();
        const panel = host.getPanel().getElement();
        const row = host.getModel().getElement().querySelector("li.selected");
        assert.equal(
          getComputedStyle(panel).backgroundColor,
          color(expected["quickInput.background"]),
        );
        assert.equal(
          parseFloat(getComputedStyle(panel).width),
          Math.min(reference.geometry.quickInputWidth, window.innerWidth - 16),
        );
        assert.equal(getComputedStyle(row).height, `${reference.geometry.quickInputRowHeight}px`);
        assert.equal(
          getComputedStyle(row).backgroundColor,
          color(expected["list.activeSelectionBackground"]),
        );
        assert.equal(
          getComputedStyle(row).color,
          color(expected["list.activeSelectionForeground"]),
        );
        const input = host.getModel().getElement().querySelector("lumine-text-editor[mini]");
        input.focus();
        assert.equal(getComputedStyle(input).backgroundColor, color(expected["input.background"]));
        assert.equal(getComputedStyle(input).borderTopColor, color(expected.focusBorder));
        assert.equal(getComputedStyle(input).boxShadow, "none");
        // Overlay decorations must keep their viewport containing block.
        assert.equal(getComputedStyle(panel).transform, "none");
        const overlay = document.createElement("lumine-overlay");
        input.appendChild(overlay);
        overlay.style.cssText = "position: fixed; top: 50px; left: 70px; width: 10px; height: 10px";
        const control = document.createElement("div");
        control.style.cssText = overlay.style.cssText;
        lumine.views.getView(lumine.workspace).appendChild(control);
        assert.equal(overlay.getBoundingClientRect().top, control.getBoundingClientRect().top);
        assert.equal(overlay.getBoundingClientRect().left, control.getBoundingClientRect().left);
        control.remove();
      });
      it("keeps primary and selected tree controls on the accent pair independently of sidebar selection", async (t) => {
        t.mock.method(lumine.themes.applicationDelegate, "invokeApp", async () => "#ddeeff");
        lumine.config.set("theme.accentSource", "system");
        await lumine.themes.refreshSystemAccentColor();
        assert.equal(color("var(--accent-background-color)"), color("#ddeeff"));
        const tree = document.createElement("div");
        tree.className = "tree-view";
        tree.tabIndex = 0;
        tree.innerHTML =
          '<button class="btn selected">Selected</button><button class="btn btn-primary">Add Folders</button>';
        document.body.appendChild(tree);
        disposables.push({ dispose: () => tree.remove() });

        for (const focused of [false, true]) {
          if (focused) tree.focus();
          else tree.blur();
          assert.equal(document.activeElement === tree, focused);
          for (const button of tree.children) {
            const style = getComputedStyle(button);
            assert.equal(style.backgroundColor, color("#ddeeff"));
            assert.equal(style.color, color("var(--accent-foreground-color)"));
          }
        }
      });
      it("keeps real command-palette rows compact until their descriptions are shown", async () => {
        const plainCommand = "aaa-vscode-ui:plain-action";
        const describedCommand = "aaa-vscode-ui:described-action";
        disposables.push(
          lumine.commands.add("lumine-workspace", {
            [plainCommand]: () => {},
            [describedCommand]: {
              description: "A visible second line for the command.",
              didDispatch: () => {},
            },
          }),
        );
        const { mainModule } = await lumine.packages.activatePackage("command-palette");
        const palette = mainModule.ensureList();
        await palette.show();
        const list = palette.selectList;
        // A picker may inherit semantic ink from the surface that opened it.
        // Ordinary labels keep their foreground while row utilities opt in.
        list.getElement().style.color = "var(--text-color-info)";
        const rowFor = (name) => list.getElement().querySelector(`li[data-event-name="${name}"]`);
        await list.selectItem(list.getItems().find((item) => item.name === describedCommand));

        for (const name of [plainCommand, describedCommand]) {
          const row = rowFor(name);
          assert.notEqual(row, null);
          assert.equal(row.querySelector(".secondary-line"), null);
          assert.equal(getComputedStyle(row).height, `${reference.geometry.quickInputRowHeight}px`);
        }
        assert.equal(
          getComputedStyle(rowFor(plainCommand).querySelector(".primary-line")).color,
          color(expected.foreground),
        );
        assert.equal(rowFor(plainCommand).querySelector(".character-match"), null);
        const plainRow = rowFor(plainCommand);
        for (const [className, variable] of [
          ["text-subtle", "--text-color-subtle"],
          ["text-error", "--text-color-error"],
        ]) {
          plainRow.classList.add(className);
          assert.equal(
            getComputedStyle(plainRow.querySelector(".primary-line")).color,
            color(`var(${variable})`),
          );
          plainRow.classList.remove(className);
        }
        assert.equal(
          getComputedStyle(rowFor(describedCommand).querySelector(".primary-line")).color,
          color(expected["list.activeSelectionForeground"]),
        );
        assert.equal(getComputedStyle(rowFor(describedCommand)).outlineStyle, "none");
        list.getElement().style.removeProperty("color");

        await palette.toggleDescriptions();
        assert.equal(
          rowFor(describedCommand).querySelector(".secondary-line").textContent,
          "A visible second line for the command.",
        );
        assert.equal(
          getComputedStyle(rowFor(describedCommand)).height,
          `${reference.geometry.quickInputRowHeight * 2}px`,
        );
        assert.equal(
          getComputedStyle(rowFor(plainCommand)).height,
          `${reference.geometry.quickInputRowHeight}px`,
        );

        await palette.toggleDescriptions();
        assert.equal(rowFor(describedCommand).querySelector(".secondary-line"), null);
        assert.equal(
          getComputedStyle(rowFor(describedCommand)).height,
          `${reference.geometry.quickInputRowHeight}px`,
        );
      });
      for (const width of [600, 260])
        it(`contains picker labels and chips in compact rows at ${width}px`, async () => {
          const longName = "repository-with-a-very-long-name-".repeat(8);
          const longPath = "C:/Projects/" + "nested-directory/".repeat(12);
          const items = [
            {
              primary: longName,
              secondary: longPath,
              icon: ["icon-repo"],
              trailing: [
                { text: "+2 −1", className: "text-subtle" },
                { text: "master", className: "badge badge-info" },
              ],
            },
            {
              primary: longName,
              secondary: "a1b2c3d " + "A long commit subject ".repeat(12),
              icon: ["icon-git-branch"],
              trailing: [
                { text: "↑2", className: "text-subtle" },
                { text: "current", className: "badge" },
              ],
            },
            {
              primary: longName,
              secondary: longPath,
              icon: ["icon-file-directory"],
              trailing: [
                { text: "locked", className: "badge badge-warning" },
                { text: "master", className: "badge badge-info" },
              ],
            },
            {
              primary: longName,
              icon: ["icon-plus"],
              trailing: [
                { text: "action", className: "tag" },
                { text: "Ctrl+Enter", className: "key-binding" },
              ],
            },
          ].map((item, id) => ({ ...item, id }));
          const host = lumine.workspace.addSelectList({
            items,
            renderItem: (item) => item,
          });
          disposables.push(host);
          await host.show();
          host.getPanel().getElement().style.width = `${width}px`;
          const rows = host.getModel().getElement().querySelectorAll("ol.list-group > li");
          assert.equal(rows.length, items.length);
          const contained = (element, container) => {
            const inner = element.getBoundingClientRect();
            const outer = container.getBoundingClientRect();
            assert.ok(inner.left >= outer.left - 0.5);
            assert.ok(inner.right <= outer.right + 0.5);
            assert.ok(inner.top >= outer.top - 0.5);
            assert.ok(inner.bottom <= outer.bottom + 0.5);
          };
          for (const [index, row] of Array.from(rows).entries()) {
            const primary = row.querySelector(".primary-line");
            const label = primary.querySelector(".primary-text");
            const trailing = primary.querySelector(".trailing-block");
            const secondary = row.querySelector(".secondary-line");
            const rowHeight = reference.geometry.quickInputRowHeight;
            assert.equal(
              row.getBoundingClientRect().height,
              rowHeight * (items[index].secondary ? 2 : 1),
            );
            assert.equal(primary.getBoundingClientRect().height, rowHeight);
            contained(primary, row);
            contained(label, primary);
            contained(trailing, primary);
            assert.ok(label.scrollWidth > label.clientWidth);
            assert.equal(getComputedStyle(label).textOverflow, "ellipsis");
            assert.equal(getComputedStyle(label).overflowX, "hidden");
            if (secondary) {
              contained(secondary, row);
              assert.ok(secondary.scrollWidth > secondary.clientWidth);
              assert.equal(getComputedStyle(secondary).textOverflow, "ellipsis");
            }
            const lineRect = primary.getBoundingClientRect();
            for (const chip of trailing.children) {
              contained(chip, primary);
              const chipRect = chip.getBoundingClientRect();
              assert.ok(
                Math.abs(chipRect.top + chipRect.height / 2 - (lineRect.top + rowHeight / 2)) <=
                  0.5,
              );
            }
          }
        });
      it("lets custom picker rows grow around multiple and wrapped descriptions", async () => {
        const host = lumine.workspace.addSelectList({
          items: ["multiple", "wrapped"],
          renderItem: (item) => {
            const row = document.createElement("li");
            row.className = "two-lines";
            const primary = document.createElement("div");
            primary.className = "primary-line";
            primary.textContent = "Custom row";
            row.appendChild(primary);
            if (item === "multiple") {
              for (const path of ["C:/Projects/one", "C:/Projects/two", "C:/Projects/three"]) {
                const secondary = document.createElement("div");
                secondary.className = "secondary-line";
                secondary.textContent = path;
                row.appendChild(secondary);
              }
            } else {
              const secondary = document.createElement("div");
              secondary.className = "secondary-line";
              secondary.textContent = "A bibliography summary that deliberately wraps. ".repeat(8);
              secondary.style.whiteSpace = "normal";
              row.appendChild(secondary);
            }
            return row;
          },
        });
        disposables.push(host);
        await host.show();
        host.getPanel().getElement().style.width = "260px";
        const [multiple, wrapped] = host
          .getModel()
          .getElement()
          .querySelectorAll("ol.list-group > li");
        const rowHeight = reference.geometry.quickInputRowHeight;
        assert.equal(multiple.getBoundingClientRect().height, rowHeight * 4);
        const summary = wrapped.querySelector(".secondary-line");
        assert.ok(summary.getBoundingClientRect().height > rowHeight);
        assert.equal(
          wrapped.getBoundingClientRect().height,
          rowHeight + summary.getBoundingClientRect().height,
        );
        for (const row of [multiple, wrapped]) {
          const rowRect = row.getBoundingClientRect();
          for (const line of row.children) {
            const lineRect = line.getBoundingClientRect();
            assert.ok(lineRect.top >= rowRect.top);
            assert.ok(lineRect.bottom <= rowRect.bottom);
          }
        }
      });
      it("uses dedicated menu colors in a real command popup", async () => {
        const anchor = document.createElement("button");
        anchor.style.cssText = "position: fixed; left: 100px; top: 100px";
        document.body.appendChild(anchor);
        disposables.push({ dispose: () => anchor.remove() });
        const popup = lumine.menu.showPopup({
          anchor,
          target: lumine.views.getView(lumine.workspace),
          template: [{ label: "Open", command: "application:open-file" }],
        });
        disposables.push(popup);
        popup.rootList.selectItem(popup.rootList.items[0], { focus: true });
        const item = popup.element.querySelector(".menu-item");
        assert.equal(item.classList.contains("disabled"), false);
        // Background-color transitions settle on the native rendering clock.
        await waitForFrames(
          () =>
            getComputedStyle(item).backgroundColor === color(expected["menu.selectionBackground"]),
          { description: "the menu selection color" },
        );
        assert.equal(
          getComputedStyle(popup.rootList.element).backgroundColor,
          color(expected["menu.background"]),
        );
        assert.equal(
          getComputedStyle(item).backgroundColor,
          color(expected["menu.selectionBackground"]),
        );
        assert.equal(getComputedStyle(item).color, color(expected["menu.selectionForeground"]));
        assert.equal(
          getComputedStyle(item.querySelector(".menu-item-keystroke")).color,
          color(expected["menu.selectionForeground"]),
        );
      });
      it("styles real popup scrollbars with reference width and opacity", async () => {
        const select = lumine.menu.createSelectBox({
          items: ["Light", "Dark", ...Array.from({ length: 30 }, (_, index) => `Entry ${index}`)],
          value: "Light",
        });
        disposables.push(select);
        document.body.appendChild(select.element);
        await select.open();
        const list = select.listElement;
        list.style.maxHeight = "100px";
        const controller = lumine.scrollbars.attach(list);
        disposables.push(controller);
        controller.write(controller.read());
        assert.equal(controller.geometry.layout, "gutter");
        assert.equal(controller.layer.classList.contains("is-persistent"), true);
        const listStyle = getComputedStyle(list);
        assert.equal(
          list.offsetWidth - list.clientWidth,
          parseFloat(listStyle.borderLeftWidth) +
            parseFloat(listStyle.borderRightWidth) +
            reference.geometry.popupScrollbarWidth,
        );
        const thumb = getComputedStyle(controller.vertical.thumb);
        assert.equal(
          getComputedStyle(controller.vertical.element).width,
          `${reference.geometry.popupScrollbarWidth}px`,
        );
        assert.equal(
          getComputedStyle(controller.vertical.element).backgroundColor,
          "rgba(0, 0, 0, 0)",
        );
        assert.equal(thumb.borderTopWidth, "0px");
        assert.equal(thumb.borderRadius, "0px");
        assert.equal(thumb.backgroundColor, color(expected["scrollbarSlider.background"]));
        assert.equal(thumb.backgroundClip, "border-box");
      });
      it("uses reference primary-button geometry and a single focus outline", () => {
        const button = document.createElement("button");
        button.className = "btn btn-primary";
        button.textContent = "Apply";
        document.body.appendChild(button);
        disposables.push({ dispose: () => button.remove() });
        const style = getComputedStyle(button);
        assert.equal(style.height, `${reference.geometry.buttonHeight}px`);
        assert.equal(style.fontSize, `${reference.geometry.buttonFontSize}px`);
        assert.equal(style.lineHeight, `${reference.geometry.buttonLineHeight}px`);
        assert.equal(style.paddingTop, `${reference.geometry.buttonPaddingVertical}px`);
        assert.equal(style.paddingLeft, `${reference.geometry.buttonPaddingHorizontal}px`);
        assert.equal(style.borderTopWidth, `${reference.geometry.buttonBorderWidth}px`);
        assert.equal(style.backgroundColor, color(expected["button.background"]));
        assert.equal(style.color, color(expected["button.foreground"]));
        const input = document.createElement("input");
        document.body.appendChild(input);
        input.focus();
        button.focus();
        input.remove();
        assert.equal(button.matches(":focus-visible"), true);
        assert.equal(getComputedStyle(button).outlineWidth, "1px");
        assert.equal(getComputedStyle(button).outlineColor, color(expected.focusBorder));
        assert.equal(getComputedStyle(button).boxShadow, "none");
      });
      it("preserves all sixteen reference terminal ANSI colors", () => {
        for (const [name, value] of Object.entries(reference.modes[mode].ansi)) {
          const suffix = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
          assert.equal(color(`var(--terminal-color-${suffix})`), color(value));
        }
      });
    });

  it("removes VS Code styles when switching to an independent alternate pair", async () => {
    await setMode("day");
    await setMode("night");
    assert.deepEqual(lumine.themes.getActiveThemeNames().sort(), [
      "vscode-night-syntax",
      "vscode-night-ui",
    ]);
    const paths = lumine.themes.getActiveThemes().flatMap((theme) => theme.getStylesheetPaths());
    const pair = await loadAlternate();
    lumine.config.set("theme.dark", pair);
    await lumine.themes.queueThemeSwitch();
    for (const p of paths) assert.equal(lumine.themes.stylesheetElementForId(p), null);
    assert.equal(color("var(--text-color)"), color("#123456"));
    assert.equal(lumine.packages.getLoadedPackage("one-theme"), undefined);
  });
  it("restores both pairs and the palette after Theme Selector preview cancellation", async () => {
    const pair = await loadAlternate();
    const other = { name: "Reference alternate", light: pair, dark: pair };
    disposables.push(lumine.themes.registerThemePack(other));
    lumine.themes.setThemePack(other);
    await setMode("day");
    const pack = await lumine.packages.activatePackage("theme-selector");
    const selector = pack.mainModule.getSelector();
    await selector.show();
    selector.preview(lumine.themes.getThemePacks().find(({ name }) => name === "VS Code Modern"));
    await lumine.themes.queueThemeSwitch();
    assert.equal(color("var(--text-color)"), color(reference.modes.day.colors.foreground));
    selector.cancel();
    await lumine.themes.queueThemeSwitch();
    assert.deepEqual(lumine.config.get("theme.light"), pair);
    assert.deepEqual(lumine.config.get("theme.dark"), pair);
    assert.equal(color("var(--text-color)"), color("#123456"));
    for (const name of ["vscode-day-ui", "vscode-day-syntax"])
      for (const p of lumine.packages.getLoadedPackage(name).getStylesheetPaths())
        assert.equal(lumine.themes.stylesheetElementForId(p), null);
  });
  it("respects the system accent and restores the theme accent", async (t) => {
    await setMode("night");
    t.mock.method(lumine.themes.applicationDelegate, "invokeApp", async () => "#112233");
    lumine.config.set("theme.accentSource", "system");
    await lumine.themes.refreshSystemAccentColor();
    assert.equal(color("var(--accent-background-color)"), color("#112233"));
    assert.equal(color("var(--progress-background-color)"), color("#112233"));
    const button = document.createElement("button");
    button.className = "btn selected";
    document.body.appendChild(button);
    disposables.push({ dispose: () => button.remove() });
    assert.equal(getComputedStyle(button).backgroundColor, color("#112233"));
    assert.equal(getComputedStyle(button).color, color("var(--accent-foreground-color)"));
    lumine.config.set("theme.accentSource", "theme");
    lumine.themes.applyAccentColor();
    assert.equal(
      color("var(--accent-background-color)"),
      color(reference.modes.night.colors["button.background"]),
    );
  });
  it("keeps both modes on the same variable contracts", () => {
    for (const type of ["ui", "syntax"]) {
      const names = ["day", "night"].map((mode) => {
        const source = fs.readFileSync(
          path.join(packageRoot, "styles", `${mode}-${type}`, "variables.css"),
          "utf8",
        );
        return [...source.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((match) => match[1]);
      });
      assert.deepEqual(names[0], names[1]);
    }
  });
});
