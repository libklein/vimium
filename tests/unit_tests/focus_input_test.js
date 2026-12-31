import * as testHelper from "./test_helper.js";
import "../../lib/keyboard_utils.js";
import "../../lib/dom_utils.js";
import "../../lib/rect.js";
import "../../lib/handler_stack.js";
import "../../lib/settings.js";
import "../../content_scripts/mode.js";
import "../../content_scripts/mode_insert.js";
import "../../content_scripts/mode_key_handler.js";
import "../../content_scripts/marks.js";
import "../../content_scripts/link_hints.js";
import "../../content_scripts/vomnibar.js";
import "../../content_scripts/hud.js";
import "../../content_scripts/mode_normal.js";

function sendKey(key, extra = {}) {
  return handlerStack.bubbleEvent(
    "keydown",
    Object.assign(
      {
        type: "keydown",
        key,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        shiftKey: false,
        preventDefault() {},
        stopImmediatePropagation() {},
      },
      extra,
    ),
  );
}

function getBadges() {
  return Array.from(document.querySelectorAll(".internal-vimium-input-hint-badge"));
}

function getHints() {
  return Array.from(document.querySelectorAll(".internal-vimium-input-hint"));
}

function setupInputs(count, height = 24) {
  const html = Array.from({ length: count }, (_, i) => `<input type="text" id="input-${i + 1}" />`)
    .join("");
  document.body.innerHTML = html;
  for (const el of document.querySelectorAll("input")) {
    stub(el, "getBoundingClientRect", () => ({ left: 10, top: 20, width: 120, height }));
  }
}

context("Input quick-jump", () => {
  let selector;

  setup(async () => {
    await testHelper.jsdomStub("pages/help_dialog_page.html");
    // deno-lint-ignore no-window
    stub(globalThis, "XPathResult", window.XPathResult);
    // deno-lint-ignore no-window
    stub(globalThis, "Element", window.Element);
    stub(globalThis, "lastFocusedInput", () => null);
    stub(DomUtils, "getVisibleClientRect", (el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? rect : null;
    });
    await Settings.onLoaded();
    Mode.reset();
    handlerStack.reset();
    new NormalMode();
    selector = null;
  });

  teardown(async () => {
    try {
      if (selector && selector.modeIsActive) {
        selector.exit();
      }
    } finally {
      Mode.reset();
      handlerStack.reset();
      await Settings.clear();
    }
  });

  should("render badges 1-9 and 0 for the first 10 inputs", () => {
    setupInputs(12, 24);
    selector = NormalModeCommands.focusInput(1);

    const hints = getHints();
    assert.equal(12, hints.length);
    assert.equal(10, getBadges().length);
    assert.equal(
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
      getBadges().map((el) => el.textContent),
    );
    assert.equal("16px", getBadges()[0].style.fontSize);
    assert.isTrue(hints[0].classList.contains("internal-vimium-selected-input-hint"));
  });

  should("omit badges when focusInputJumpPrefix is DISABLED", async () => {
    await Settings.set("focusInputJumpPrefix", "DISABLED");
    setupInputs(3);
    selector = NormalModeCommands.focusInput(1);

    assert.equal(3, getHints().length);
    assert.equal(0, getBadges().length);
  });

  should("keep the 1-input fast-path without lingering overlay", () => {
    setupInputs(1);
    selector = NormalModeCommands.focusInput(1);

    assert.equal("input-1", document.activeElement.id);
    assert.equal(null, document.getElementById("vimiumInputMarkerContainer"));
    assert.isFalse(selector.modeIsActive);
  });

  should("focus inputs via quick-jump and stay in FocusSelector", () => {
    setupInputs(11);
    selector = NormalModeCommands.focusInput(1);

    // Lone modifier keydown must not exit FocusSelector.
    sendKey("Control", { code: "ControlLeft", ctrlKey: true });
    assert.isTrue(selector.modeIsActive);

    sendKey("3", { code: "Digit3", ctrlKey: true });
    assert.equal("input-3", document.activeElement.id);
    assert.isTrue(selector.modeIsActive);
    assert.isFalse(getHints()[0].classList.contains("internal-vimium-selected-input-hint"));
    assert.isTrue(getHints()[2].classList.contains("internal-vimium-selected-input-hint"));

    sendKey("0", { code: "Digit0", ctrlKey: true });
    assert.equal("input-10", document.activeElement.id);
    assert.isTrue(selector.modeIsActive);
    assert.isTrue(getHints()[9].classList.contains("internal-vimium-selected-input-hint"));
  });

  should("support altKey with non-ASCII event.key and numpad digits", async () => {
    await Settings.set("focusInputJumpPrefix", "altKey");
    setupInputs(5);
    selector = NormalModeCommands.focusInput(1);

    // On macOS, Alt+2 sets event.key to a symbol while event.code is Digit2.
    sendKey("™", { code: "Digit2", altKey: true });
    assert.equal("input-2", document.activeElement.id);
    assert.isTrue(selector.modeIsActive);

    sendKey("4", { code: "Numpad4", altKey: true });
    assert.equal("input-4", document.activeElement.id);
    assert.isTrue(selector.modeIsActive);
  });

  should("suppress unused quick-jump numbers and stay in FocusSelector", () => {
    setupInputs(3);
    selector = NormalModeCommands.focusInput(1);

    sendKey("5", { code: "Digit5", ctrlKey: true });
    assert.equal("input-1", document.activeElement.id);
    assert.isTrue(selector.modeIsActive);
  });

  should("exit FocusSelector on non-quick-jump keys", () => {
    setupInputs(3);
    selector = NormalModeCommands.focusInput(1);

    sendKey("a", { code: "KeyA" });
    assert.isFalse(selector.modeIsActive);
    assert.equal(null, document.getElementById("vimiumInputMarkerContainer"));
  });
});
