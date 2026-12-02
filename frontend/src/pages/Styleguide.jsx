import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../services/apiClient";
import "./Styleguide.css";

const THEME_KEY = "techpulse_styleguide_theme_v2";

function entriesOf(value) {
  return value && typeof value === "object" ? Object.entries(value) : [];
}

function escapeCssValue(value) {
  return String(value).replace(/[;{}\n\r]/g, "");
}

function cleanName(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function toTokens(styleguide) {
  const tokens = { colors: {}, typography: {}, spacing: {}, shadows: {}, components: {}, fonts: {} };
  for (const [name, value] of entriesOf(styleguide?.colors)) tokens.colors[name] = value;
  for (const [name, value] of entriesOf(styleguide?.typography?.headings)) tokens.typography[name] = value;
  if (styleguide?.typography?.p) tokens.typography.body = styleguide.typography.p;
  for (const [name, value] of entriesOf(styleguide?.elementSpacing)) tokens.spacing[name] = value;
  for (const [name, value] of entriesOf(styleguide?.shadows)) tokens.shadows[name] = value;
  for (const [name, value] of entriesOf(styleguide?.components)) tokens.components[name] = value;
  for (const [name, value] of entriesOf(styleguide?.fontLinks)) tokens.fonts[name] = value;
  return tokens;
}

function cssExport(styleguide) {
  const declarations = [];
  for (const [name, value] of entriesOf(styleguide?.colors)) {
    if (typeof value === "string") declarations.push(`  --color-${cleanName(name)}: ${escapeCssValue(value)};`);
  }
  for (const [family, info] of entriesOf(styleguide?.fontLinks)) {
    declarations.push(`  --font-${cleanName(family)}: ${escapeCssValue(`"${info?.displayName || family}"`)};`);
  }
  for (const [group, values] of [["space", styleguide?.elementSpacing], ["shadow", styleguide?.shadows]]) {
    for (const [name, value] of entriesOf(values)) {
      if (typeof value === "string") declarations.push(`  --${group}-${cleanName(name)}: ${escapeCssValue(value)};`);
    }
  }
  const typeEntries = [
    ...entriesOf(styleguide?.typography?.headings).map(([name, value]) => [`heading-${name}`, value]),
    ...(styleguide?.typography?.p ? [["body", styleguide.typography.p]] : []),
  ];
  for (const [name, value] of typeEntries) {
    for (const prop of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing"]) {
      if (value?.[prop] !== undefined && value[prop] !== null) {
        const cssProp = prop.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
        declarations.push(`  --type-${cleanName(name)}-${cssProp}: ${escapeCssValue(value[prop])};`);
      }
    }
  }
  for (const [component, variants] of entriesOf(styleguide?.components)) {
    for (const [variant, values] of entriesOf(variants)) {
      for (const [name, value] of entriesOf(values)) {
        if (typeof value === "string" || typeof value === "number") {
          declarations.push(`  --component-${cleanName(component)}-${cleanName(variant)}-${cleanName(name)}: ${escapeCssValue(value)};`);
        }
      }
    }
  }
  return `:root {\n${declarations.join("\n")}\n}\n`;
}

function tailwindExport(styleguide) {
  const colors = Object.fromEntries(entriesOf(styleguide?.colors));
  const spacing = Object.fromEntries(entriesOf(styleguide?.elementSpacing));
  const boxShadow = Object.fromEntries(entriesOf(styleguide?.shadows));
  const fontFamily = {};
  for (const [name, info] of entriesOf(styleguide?.fontLinks)) {
    fontFamily[cleanName(name)] = [info?.displayName || name, info?.category || "sans-serif"];
  }
  for (const [, type] of entriesOf(styleguide?.typography?.headings)) {
    if (type?.fontFamily && !fontFamily[cleanName(type.fontFamily)]) {
      fontFamily[cleanName(type.fontFamily)] = [type.fontFamily, ...(type.fontFallbacks || [])];
    }
  }
  const borderRadius = {};
  const fontSize = {};
  for (const [name, type] of entriesOf(styleguide?.typography?.headings)) {
    if (type?.fontSize) fontSize[name] = type.fontSize;
  }
  if (styleguide?.typography?.p?.fontSize) fontSize.body = styleguide.typography.p.fontSize;
  for (const [name, component] of entriesOf(styleguide?.components)) {
    if (component?.borderRadius) borderRadius[name] = component.borderRadius;
    for (const [variant, value] of entriesOf(component)) {
      if (value?.borderRadius) borderRadius[`${name}-${variant}`] = value.borderRadius;
    }
  }
  return `/** Generated from Context.dev styleguide data. Review before use. */\nmodule.exports = {\n  theme: {\n    extend: ${JSON.stringify({ colors, spacing, boxShadow, fontFamily, fontSize, borderRadius }, null, 4).replace(/^/gm, "    ")}\n  }\n};\n`;
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function mapThemeVars(styleguide) {
  const colors = styleguide?.colors || {};
  const card = styleguide?.components?.card || {};
  const button = styleguide?.components?.button?.primary || {};
  const spacing = styleguide?.elementSpacing || {};
  const shadows = styleguide?.shadows || {};
  const mappings = {
    "--bg-primary": colors.background,
    "--bg-card": card.backgroundColor,
    "--text-primary": colors.text,
    "--text-heading": colors.text,
    "--green": colors.accent,
    "--green-dim": colors.accent,
    "--border-primary": card.borderColor || button.borderColor,
    "--radius-md": card.borderRadius || button.borderRadius,
    "--shadow-card": card.boxShadow || shadows.md,
    "--space-xs": spacing.xs,
    "--space-sm": spacing.sm,
    "--space-md": spacing.md,
    "--space-lg": spacing.lg,
    "--space-xl": spacing.xl,
  };
  return Object.fromEntries(Object.entries(mappings).filter(([, value]) => typeof value === "string" && value.trim()));
}

function fontFaceStyles(fonts) {
  const rules = [];
  for (const [family, info] of fonts) {
    for (const face of Array.isArray(info?.faces) ? info.faces : []) {
      const url = typeof face?.url === "string" ? face.url : "";
      if (!url.startsWith("https://") && !url.startsWith("data:font/")) continue;
      const safeUrl = url.replace(/[\\"\n\r]/g, "");
      const safeFamily = String(info?.displayName || family).replace(/[\\"\n\r]/g, "");
      const style = /^(normal|italic|oblique(?:\s[-+\d.]+deg)?)$/.test(face.style || "") ? face.style : "normal";
      const weight = /^(normal|bold|[1-9]\d{0,2}(?:\s+[1-9]\d{0,2})?)$/.test(String(face.weight || "")) ? face.weight : "normal";
      rules.push(`@font-face{font-family:"${safeFamily}";src:url("${safeUrl}");font-style:${style};font-weight:${weight};font-display:swap}`);
    }
  }
  return rules.join("\n");
}

function useAppliedTheme() {
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(THEME_KEY) || "{}");
      for (const [name, value] of Object.entries(saved)) document.documentElement.style.setProperty(name, value);
    } catch {
      window.localStorage.removeItem(THEME_KEY);
    }
  }, []);

  return (vars) => {
    for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
    window.localStorage.setItem(THEME_KEY, JSON.stringify(vars));
  };
}

function ColorSwatch({ name, value }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  }
  return <button className="sg-color" onClick={copy} title={`Copy ${value}`}>
    <span className="sg-color-chip" style={{ backgroundColor: value }} />
    <span className="sg-color-meta"><b>{name}</b><code>{copied ? "COPIED" : value}</code></span>
    <span className="sg-copy" aria-hidden="true">{copied ? "✓" : "↗"}</span>
  </button>;
}

function Section({ eyebrow, title, count, children, className = "" }) {
  return <section className={`sg-panel ${className}`}>
    <header className="sg-panel-head"><div><span className="sg-eyebrow">{eyebrow}</span><h2>{title}</h2></div>{count !== undefined && <span className="sg-count">{count} ITEMS</span>}</header>
    {children}
  </section>;
}

export default function Styleguide() {
  const [target, setTarget] = useState("");
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const applyTheme = useAppliedTheme();
  const styleguide = payload?.styleguide;
  const tokens = useMemo(() => styleguide ? toTokens(styleguide) : null, [styleguide]);
  const fonts = entriesOf(styleguide?.fontLinks);
  const discoveredFontCss = useMemo(() => fontFaceStyles(fonts), [fonts]);
  const typography = [
    ...entriesOf(styleguide?.typography?.headings).map(([name, value]) => [name.toUpperCase(), value]),
    ...(styleguide?.typography?.p ? [["PARAGRAPH", styleguide.typography.p]] : []),
  ];

  async function extract(refresh = false) {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest("/styleguide/extract", {
        method: "POST",
        body: { target, refresh },
      });
      setPayload(result);
    } catch (requestError) {
      setError(requestError.message || "Extraction failed. Check the URL and try again.");
    } finally {
      setLoading(false);
    }
  }

  function applyTokens() {
    const mapped = mapThemeVars(styleguide);
    if (!Object.keys(mapped).length) {
      setNotice("No compatible values were returned to apply.");
      return;
    }
    applyTheme(mapped);
    setNotice(`${Object.keys(mapped).length} existing theme variables applied in this browser.`);
  }

  function resetAppliedTokens() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(THEME_KEY) || "{}");
      for (const name of Object.keys(saved)) document.documentElement.style.removeProperty(name);
      window.localStorage.removeItem(THEME_KEY);
      setNotice("The saved styleguide theme was removed from this browser.");
    } catch {
      window.localStorage.removeItem(THEME_KEY);
    }
  }

  return <main className="page-content sg-page">
    {discoveredFontCss && <style>{discoveredFontCss}</style>}
    <div className="container">
      <header className="sg-hero">
        <div className="sg-hero-copy"><span className="sg-eyebrow"><i /> CONTEXT.DEV / BRAND INTELLIGENCE</span>
          <h1>Website <span>styleguide</span><br />extractor</h1>
          <p>Inspect the visual language behind any public website. Explore its tokens, preview components, and export a design system you can build with.</p>
        </div>
        <div className="sg-orbit" aria-hidden="true"><span>TYPE</span><span>COLOR</span><span>SPACE</span><b>DS</b></div>
      </header>

      <form className="sg-search" onSubmit={(event) => { event.preventDefault(); extract(false); }}>
        <label htmlFor="sg-target">WEBSITE DOMAIN OR PAGE URL</label>
        <div className="sg-search-row"><span className="sg-globe">◎</span>
          <input id="sg-target" type="text" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="linear.app or https://linear.app/pricing" autoComplete="url" />
          {payload && <button type="button" className="sg-button sg-button-quiet" disabled={loading} onClick={() => extract(true)} title="Fetch fresh data with maxAgeMs 0">↻ <span>REFRESH</span></button>}
          <button className="sg-button sg-button-primary" disabled={loading || target.trim().length < 3}>{loading ? <><i className="sg-spinner" /> SCANNING</> : <>EXTRACT STYLEGUIDE <span>→</span></>}</button>
        </div>
        <div className="sg-search-foot"><span>PUBLIC SITES ONLY · DOMAIN OR EXACT PAGE URL</span>{payload?.cache_metadata && <span>{payload.cache_metadata.status.toUpperCase()} · {Math.round((payload.cache_metadata.age_ms || 0) / 1000)}S CACHE AGE</span>}</div>
      </form>

      {error && <div className="sg-alert" role="alert">{error}</div>}
      {notice && <div className="sg-notice" role="status">{notice}</div>}

      {!styleguide && !loading && <div className="sg-empty"><div className="sg-empty-mark">✳</div><span className="sg-eyebrow">READY WHEN YOU ARE</span><h2>Start with a website</h2><p>Enter a domain or specific page above. The extractor will map its visual system into a browsable token library.</p><div className="sg-empty-tags"><span>COLORS</span><span>TYPE</span><span>FONTS</span><span>COMPONENTS</span></div></div>}

      {styleguide && <>
        <div className="sg-result-top"><div><span className="sg-eyebrow">EXTRACTED DESIGN SYSTEM</span><h2>{payload.domain || target}</h2></div><div className="sg-result-status"><span className="sg-live-dot" />{styleguide.mode?.toUpperCase() || "STYLEGUIDE"} MODE <span>·</span> {payload.finalDOMState || "loaded"}</div></div>
        <div className="sg-dashboard">
          <Section eyebrow="01 / COLOR" title="Color palette" count={entriesOf(styleguide.colors).length} className="sg-colors-panel">
            <div className="sg-colors-grid">{entriesOf(styleguide.colors).map(([name, value]) => <ColorSwatch key={name} name={name} value={value} />)}</div>
          </Section>

          <Section eyebrow="02 / TYPE" title="Typography" count={typography.length} className="sg-type-panel">
            <div className="sg-type-list">{typography.map(([name, type]) => <article className="sg-type-row" key={name}>
              <div className="sg-type-sample" style={{ fontFamily: [type.fontFamily, ...(type.fontFallbacks || [])].filter(Boolean).map((font) => `"${font.replaceAll('"', '')}"`).join(", ") || "inherit", fontSize: type.fontSize || "1rem", fontWeight: type.fontWeight || 400, lineHeight: type.lineHeight || 1.2, letterSpacing: type.letterSpacing || "normal" }}>{name === "PARAGRAPH" ? "The quick brown fox jumps over the lazy dog." : "Design with intention."}</div>
              <div className="sg-type-info"><b>{name}</b><span>{type.fontFamily || "Unknown family"}</span><code>{[type.fontSize, `w${type.fontWeight || "?"}`, type.lineHeight ? `lh ${type.lineHeight}` : null].filter(Boolean).join(" · ")}</code></div>
            </article>)}</div>
          </Section>

          <Section eyebrow="03 / FONT FILES" title="Font explorer" count={fonts.length}>
            {fonts.length ? <div className="sg-font-list">{fonts.map(([family, info]) => <article className="sg-font-row" key={family}>
              <div><h3 style={{ fontFamily: `"${(info.displayName || family).replaceAll('"', '')}", sans-serif` }}>{info.displayName || family}</h3><span>{info.category || info.type || "FONT FAMILY"}</span></div>
              <div className="sg-font-faces">{(Array.isArray(info.faces) ? info.faces : []).map((face, index) => <a key={`${face.url}-${index}`} className="sg-font-face" href={face.url?.startsWith("https://") ? face.url : undefined} target="_blank" rel="noreferrer"><span>{face.style || "normal"}</span><b>{face.weight || "variable"}</b>{face.width && <small>{face.width}</small>}</a>)}{!info.faces?.length && <span className="sg-muted">No downloadable font faces were found.</span>}</div>
            </article>)}</div> : <p className="sg-muted sg-panel-empty">No font links were detected. The typography preview still uses each reported family with browser fallbacks.</p>}
          </Section>

          <Section eyebrow="04 / SPACING" title="Spacing scale" count={entriesOf(styleguide.elementSpacing).length}>
            <div className="sg-space-list">{entriesOf(styleguide.elementSpacing).map(([name, value]) => <div className="sg-space-row" key={name}><code>{name}</code><span className="sg-space-track"><i style={{ width: `min(100%, ${Math.max(8, Math.min(100, parseFloat(value) * 14 || 8))}%)` }} /></span><b>{value}</b></div>)}</div>
          </Section>

          <Section eyebrow="05 / ELEVATION" title="Shadows & radius" count={entriesOf(styleguide.shadows).length + (styleguide.components?.card?.borderRadius ? 1 : 0)}>
            <div className="sg-shadow-grid">{entriesOf(styleguide.shadows).map(([name, value]) => <div className="sg-shadow-card" key={name}><span style={{ boxShadow: value }}>{name}</span><code>{value}</code></div>)}</div>
            {styleguide.components?.card?.borderRadius && <div className="sg-radius-preview"><span style={{ borderRadius: styleguide.components.card.borderRadius }} /><div><b>Card radius</b><code>{styleguide.components.card.borderRadius}</code></div></div>}
          </Section>

          <Section eyebrow="06 / COMPONENTS" title="Component previews" count={(styleguide.components?.button ? Object.keys(styleguide.components.button).length : 0) + (styleguide.components?.card ? 1 : 0)} className="sg-components-panel">
            <div className="sg-component-grid">{entriesOf(styleguide.components?.button).map(([name, button]) => <div className="sg-preview-wrap" key={name}><span>{name} button</span><button className="sg-preview-button" style={{ background: button.backgroundColor || "transparent", color: button.color || "inherit", borderColor: button.borderColor, borderRadius: button.borderRadius, borderWidth: button.borderWidth, borderStyle: button.borderStyle || "solid", padding: button.padding, minWidth: button.minWidth, minHeight: button.minHeight, fontFamily: button.fontFamily, fontSize: button.fontSize, fontWeight: button.fontWeight, boxShadow: button.boxShadow }}>{name === "link" ? "Explore more ↗" : "Get started"}</button><code>{button.borderRadius || "radius n/a"} · {button.fontSize || "size n/a"}</code></div>)}
              {styleguide.components?.card && <article className="sg-demo-card" style={{ background: styleguide.components.card.backgroundColor, color: styleguide.components.card.textColor, borderColor: styleguide.components.card.borderColor, borderWidth: styleguide.components.card.borderWidth, borderStyle: styleguide.components.card.borderStyle || "solid", borderRadius: styleguide.components.card.borderRadius, padding: styleguide.components.card.padding, boxShadow: styleguide.components.card.boxShadow }}><span>FEATURED / 01</span><h3>Thoughtful by design.</h3><p>A live preview of the extracted card surface, border and elevation tokens.</p></article>}
            </div>
          </Section>
        </div>

        <section className="sg-export-panel"><div><span className="sg-eyebrow">07 / TAKE IT WITH YOU</span><h2>Export the system</h2><p>Save portable tokens to use in your next project.</p></div>
          <div className="sg-export-actions"><button onClick={() => downloadFile("styleguide.tokens.json", `${JSON.stringify(tokens, null, 2)}\n`, "application/json")}>↓ <span>JSON TOKENS</span></button><button onClick={() => downloadFile("styleguide.css", cssExport(styleguide), "text/css")}>↓ <span>CSS VARIABLES</span></button><button onClick={() => downloadFile("tailwind.config.js", tailwindExport(styleguide), "text/javascript")}>↓ <span>TAILWIND CONFIG</span></button></div>
        </section>
        <section className="sg-apply-panel"><div><span className="sg-eyebrow">OPTIONAL / LOCAL THEME</span><h2>Apply tokens to TechPulse</h2><p>Preview the extracted palette across this site. This updates existing theme variables in this browser only; it does not edit your source files.</p></div><div className="sg-apply-actions"><button className="sg-button sg-button-primary" onClick={applyTokens}>APPLY TO THIS BROWSER <span>→</span></button><button className="sg-reset-button" onClick={resetAppliedTokens}>RESET APPLIED THEME</button></div></section>
      </>}
    </div>
  </main>;
}
