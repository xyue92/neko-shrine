import { COAT_KEYS, coatPreviewDataURL, type CoatKey } from "../scene/coat";
import { t } from "../i18n";

/**
 * Populate `container` with the 8 coat choices as radio rows, each showing a
 * small procedurally-drawn silhouette preview. Returns a getter for the
 * currently selected coat. `name` must be unique per radio group on the page.
 */
export function buildCoatRadios(
  container: HTMLElement,
  name: string,
  selected: CoatKey = "orange"
): () => CoatKey {
  container.innerHTML = "";
  for (const key of COAT_KEYS) {
    const label = document.createElement("label");
    label.className = "coat-row";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = key;
    if (key === selected) input.checked = true;

    const img = document.createElement("img");
    img.className = "coat-preview";
    img.src = coatPreviewDataURL(key);
    img.alt = "";
    img.width = 32;
    img.height = 32;

    const text = document.createElement("span");
    text.textContent = t(`coat.${key}`);

    label.append(input, img, text);
    container.appendChild(label);
  }

  return () => {
    const checked = container.querySelector<HTMLInputElement>(
      `input[name="${name}"]:checked`
    );
    return (checked?.value as CoatKey) ?? "orange";
  };
}
