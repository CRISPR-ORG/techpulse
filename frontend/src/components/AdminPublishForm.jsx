import { useRef, useState } from "react";
import { CampusPulseMarkdown } from "../pages/CampusPulseArticle";

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

function optimizeImage(file) {
  return new Promise((resolve, reject) => {
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      reject(new Error("Choose a PNG, JPEG, WebP, or GIF image."));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error("Image files must be under 12 MB."));
      return;
    }

    createImageBitmap(file)
      .then((bitmap) => {
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image processing is unavailable in this browser.");
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        resolve(canvas.toDataURL("image/webp", 0.75));
      })
      .catch(() => reject(new Error("This image could not be opened.")));
  });
}

const FORMATTING_ACTIONS = [
  { label: "H2", prefix: "## ", suffix: "", title: "Heading" },
  { label: "H3", prefix: "### ", suffix: "", title: "Subheading" },
  { label: "B", prefix: "**", suffix: "**", title: "Bold" },
  { label: "I", prefix: "_", suffix: "_", title: "Italic" },
  { label: "❝", prefix: "> ", suffix: "", title: "Quote" },
  { label: "• List", prefix: "- ", suffix: "", title: "Bulleted list" },
  { label: "1. List", prefix: "1. ", suffix: "", title: "Numbered list" },
  { label: "Link", prefix: "[", suffix: "](https://)", title: "Link" },
];

export default function AdminPublishForm({
  values,
  errors,
  onFieldChange,
  onSubmit,
  isSubmitting,
}) {
  const bodyRef = useRef(null);
  const coverImageInputRef = useRef(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [imageError, setImageError] = useState("");
  const [bodyImageUrl, setBodyImageUrl] = useState("");
  const [imageAlt, setImageAlt] = useState("");
  const [imageCaption, setImageCaption] = useState("");
  const [imageWidth, setImageWidth] = useState("100%");
  const [imageAlignment, setImageAlignment] = useState("center");
  const [isPreviewing, setIsPreviewing] = useState(false);

  function insertAtCursor(text) {
    const textarea = bodyRef.current;
    if (!textarea) {
      onFieldChange("content", `${values.content}${text}`);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const content = values.content || "";
    const updated = `${content.slice(0, start)}${text}${content.slice(end)}`;
    onFieldChange("content", updated);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + text.length, start + text.length);
    });
  }

  function formatSelection(action) {
    const textarea = bodyRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = values.content.slice(start, end) || "Write here";
    const replacement = `${action.prefix}${selected}${action.suffix}`;
    const updated = `${values.content.slice(0, start)}${replacement}${values.content.slice(end)}`;
    onFieldChange("content", updated);
    requestAnimationFrame(() => {
      textarea.focus();
      const selectionStart = start + action.prefix.length;
      textarea.setSelectionRange(selectionStart, selectionStart + selected.length);
    });
  }

  async function handleCoverUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setImageError("");
    setIsProcessingImage(true);
    try {
      const image = await optimizeImage(file);
      if (image.length > 1.5 * 1024 * 1024) throw new Error("Compressed cover image must be under 1.5 MB.");
      onFieldChange("imageUrl", image);
    } catch (error) {
      setImageError(error.message || "Unable to add this image.");
    } finally {
      setIsProcessingImage(false);
    }
  }

  function insertImageUrl() {
    setImageError("");
    let imageUrl;
    try {
      const parsed = new URL(bodyImageUrl.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid protocol");
      imageUrl = parsed.href.replace(/\)/g, "%29");
    } catch {
      setImageError("Enter a valid http or https image URL.");
      return;
    }

    const alt = (imageAlt || "Story image").replace(/[\]\n]/g, " ");
    const caption = imageCaption.replace(/["\n]/g, " ").trim();
    const title = caption ? ` "${caption}"` : "";
    const imageMarkdown = `\n\n![${alt}](${imageUrl}${title}){width=${imageWidth} align=${imageAlignment}}\n\n`;
    insertAtCursor(imageMarkdown);
    setBodyImageUrl("");
  }

  return (
    <form className="admin-form card" onSubmit={onSubmit} noValidate>
      <div className="admin-form-header">
        <p className="admin-panel-label">// WRITE A POST</p>
        <h2 className="admin-panel-title">Create a Campus Pulse story</h2>
        <p className="admin-panel-subtitle">
          Write the full story, add images, and preview it in the blog layout before publishing.
        </p>
      </div>

      <div className="admin-form-grid">
        <div className="admin-field admin-field--full">
          <label htmlFor="admin-category" className="admin-field-label">Publish to <span className="admin-required">*</span></label>
          <select
            id="admin-category"
            className={`admin-input admin-select ${errors.category ? "is-error" : ""}`}
            value={values.category}
            onChange={(event) => onFieldChange("category", event.target.value)}
          >
            <option value="campus-pulse">Campus Pulse</option>
            <option value="fests">Fests</option>
            <option value="clubs">Clubs</option>
          </select>
          <p className="admin-field-help">This decides which section will list the post.</p>
          {errors.category ? <p className="admin-field-error">{errors.category}</p> : null}
        </div>

        <div className="admin-field admin-field--full">
          <label htmlFor="admin-title" className="admin-field-label">Story title <span className="admin-required">*</span></label>
          <input
            id="admin-title"
            className={`admin-input ${errors.title ? "is-error" : ""}`}
            value={values.title}
            onChange={(event) => onFieldChange("title", event.target.value)}
            placeholder="Give your story a clear headline"
            maxLength={180}
          />
          {errors.title ? <p className="admin-field-error">{errors.title}</p> : null}
        </div>

        <div className="admin-field admin-field--full">
          <label htmlFor="admin-description" className="admin-field-label">Short summary <span className="admin-required">*</span></label>
          <textarea
            id="admin-description"
            className={`admin-input admin-textarea admin-summary-input ${errors.description ? "is-error" : ""}`}
            value={values.description}
            onChange={(event) => onFieldChange("description", event.target.value)}
            placeholder="A short preview shown in the Campus Pulse feed"
            rows={3}
            maxLength={1200}
          />
          <p className="admin-field-help">Keep it to a few sentences. The full story goes in the editor below.</p>
          {errors.description ? <p className="admin-field-error">{errors.description}</p> : null}
        </div>

        <div className="admin-field admin-field--full">
          <label className="admin-field-label">Cover image</label>
          <div className="admin-cover-tools">
            <input
              className="admin-input"
              aria-label="Cover image URL"
              type="url"
              value={values.imageUrl.startsWith("data:") ? "" : values.imageUrl}
              onChange={(event) => onFieldChange("imageUrl", event.target.value)}
              placeholder="Paste an image URL or upload a cover"
            />
              <input ref={coverImageInputRef} className="admin-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleCoverUpload} />
            <button type="button" className="admin-tool-button" onClick={() => coverImageInputRef.current?.click()} disabled={isProcessingImage}>
              {isProcessingImage ? "Optimizing…" : "Upload cover"}
            </button>
            {values.imageUrl ? <button type="button" className="admin-tool-button" onClick={() => onFieldChange("imageUrl", "")}>Remove</button> : null}
          </div>
          {values.imageUrl ? <img className="admin-cover-preview" src={values.imageUrl} alt="Cover preview" /> : null}
          {errors.imageUrl ? <p className="admin-field-error">{errors.imageUrl}</p> : null}
        </div>

        <div className="admin-field admin-field--full admin-editor-field">
          <div className="admin-editor-label-row">
            <label htmlFor="admin-content" className="admin-field-label">Story body <span className="admin-required">*</span></label>
            <span className="admin-editor-hint">Format text and place images in your story</span>
          </div>
          <div className="admin-editor-toolbar" role="toolbar" aria-label="Story formatting">
            {FORMATTING_ACTIONS.map((action) => (
              <button key={action.label} type="button" className="admin-tool-button" title={action.title} onClick={() => formatSelection(action)}>
                {action.label}
              </button>
            ))}
            <input className="admin-image-url" type="url" value={bodyImageUrl} onChange={(event) => setBodyImageUrl(event.target.value)} placeholder="https://example.com/image.jpg" aria-label="Image URL to insert into story" />
            <input className="admin-image-alt" value={imageAlt} onChange={(event) => setImageAlt(event.target.value)} placeholder="Alt text" aria-label="Image alternative text" />
            <input className="admin-image-caption" value={imageCaption} onChange={(event) => setImageCaption(event.target.value)} placeholder="Caption (optional)" aria-label="Image caption" />
            <select className="admin-image-select" value={imageWidth} onChange={(event) => setImageWidth(event.target.value)} aria-label="Image size">
              <option value="50%">Small</option><option value="75%">Medium</option><option value="100%">Large</option>
            </select>
            <select className="admin-image-select" value={imageAlignment} onChange={(event) => setImageAlignment(event.target.value)} aria-label="Image alignment">
              <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
            </select>
            <button type="button" className="admin-tool-button admin-image-button" onClick={insertImageUrl}>
              Add image URL
            </button>
            <button type="button" className="admin-tool-button admin-preview-button" onClick={() => setIsPreviewing((value) => !value)}>
              {isPreviewing ? "Edit" : "Preview"}
            </button>
          </div>
          {isPreviewing ? (
            <div className="admin-writing-preview">
              {values.imageUrl ? <img src={values.imageUrl} alt="Post cover preview" /> : null}
              <div className="admin-writing-preview-copy">
                <p className="section-label">{values.category.replace("-", " ").toUpperCase()} PREVIEW</p>
                <h3>{values.title || "Your story title"}</h3>
                {values.description ? <p className="admin-writing-preview-summary">{values.description}</p> : null}
                <CampusPulseMarkdown content={values.content} />
              </div>
            </div>
          ) : (
            <textarea
              ref={bodyRef}
              id="admin-content"
              className={`admin-input admin-textarea admin-editor ${errors.content ? "is-error" : ""}`}
              value={values.content}
              onChange={(event) => onFieldChange("content", event.target.value)}
              placeholder={"Start your story…\n\nUse the toolbar to add headings, emphasis, quotes, lists, links, and images."}
              rows={18}
              maxLength={2.5 * 1024 * 1024}
            />
          )}
          {errors.content ? <p className="admin-field-error">{errors.content}</p> : null}
          {imageError ? <p className="admin-field-error">{imageError}</p> : null}
          <p className="admin-field-help">Add images to the story using a direct image URL.</p>
        </div>

        <div className="admin-field">
          <label htmlFor="admin-url" className="admin-field-label">Source link</label>
          <input id="admin-url" className={`admin-input ${errors.url ? "is-error" : ""}`} type="url" value={values.url} onChange={(event) => onFieldChange("url", event.target.value)} placeholder="https://source.example/article" />
          <p className="admin-field-help">Optional. The post gets its own Campus Pulse page.</p>
          {errors.url ? <p className="admin-field-error">{errors.url}</p> : null}
        </div>

        <div className="admin-field">
          <label htmlFor="admin-sourceName" className="admin-field-label">Author or source</label>
          <input id="admin-sourceName" className="admin-input" value={values.sourceName} onChange={(event) => onFieldChange("sourceName", event.target.value)} placeholder="Campus Pulse" />
        </div>

        <div className="admin-field">
          <label htmlFor="admin-publishedAt" className="admin-field-label">Publish date</label>
          <input id="admin-publishedAt" className="admin-input" type="datetime-local" value={values.publishedAt} onChange={(event) => onFieldChange("publishedAt", event.target.value)} />
          <p className="admin-field-help">Optional. Leave empty to publish now.</p>
          {errors.publishedAt ? <p className="admin-field-error">{errors.publishedAt}</p> : null}
        </div>
      </div>

      <div className="admin-form-actions">
        <button type="submit" className="btn btn--green" disabled={isSubmitting || isProcessingImage}>
          <span>{isSubmitting ? "Publishing…" : "Publish story"}</span>
        </button>
      </div>
    </form>
  );
}
