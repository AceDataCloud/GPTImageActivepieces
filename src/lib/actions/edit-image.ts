import { createAction, Property } from '@activepieces/pieces-framework';

import { gptImageAuth } from '../auth';
import { imageCatalogOptions, supportsExplicitQuality } from '../common/catalog';
import { gptImageClient } from '../common/client';

function httpsUrl(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || /[\s\\]/u.test(value.trim())) {
    throw new Error('Enter ' + label + ' as an HTTPS URL without embedded credentials.');
  }
  const text = value.trim();
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error();
    return text;
  } catch {
    throw new Error('Enter ' + label + ' as an HTTPS URL without embedded credentials.');
  }
}

function referenceImages(value: unknown): string[] {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Provide at least one reference image URL.');
  const text = value.trim();
  let items: unknown;
  if (text.startsWith('[')) {
    try { items = JSON.parse(text); } catch { throw new Error('Enter reference images as a JSON array or one URL per line.'); }
  } else {
    items = text.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > 16) {
    throw new Error('Provide 1 to 16 reference image URLs.');
  }
  return items.map((item) => httpsUrl(item, 'each reference image'));
}

function optionalChoice(value: unknown, values: readonly string[], label: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !values.includes(value)) throw new Error('Choose a supported ' + label + '.');
  return value;
}

export const editImage = createAction({
  name: 'edit_image',
  displayName: 'Edit a GPT Image',
  description: 'Submit one billable edit from reference image URLs and retrieve the original task ID.',
  auth: gptImageAuth,
  props: {
    imageUrls: Property.LongText({
      displayName: 'Reference image URLs', required: true,
      description: 'Public HTTPS URLs, one per line or a JSON array; 1–16 images. DALL-E 2 accepts one. Use only material you are authorized to edit.',
    }),
    prompt: Property.LongText({ displayName: 'Edit instructions', required: true }),
    model: Property.Dropdown({
      auth: undefined, displayName: 'Model', required: true, defaultValue: 'gpt-image-2', refreshers: [],
      description: 'Current models from the image-editing API. Model selection affects pricing.',
      options: async () => imageCatalogOptions('model', undefined, 'edit'),
    }),
    quality: Property.Dropdown({
      auth: undefined, displayName: 'Quality', required: false, refreshers: ['model'],
      description: 'Optional; leave empty to use the model default.',
      options: async ({ model }) => imageCatalogOptions('quality', model, 'edit'),
    }),
    size: Property.ShortText({
      displayName: 'Size', required: false,
      description: 'Optional auto or WIDTHxHEIGHT. When empty the API chooses a size from the prompt or first image.',
    }),
    count: Property.Number({ displayName: 'Image count', required: true, defaultValue: 1,
      description: '1–10; DALL-E 3 supports one. Check current model pricing.' }),
    background: Property.StaticDropdown({ displayName: 'Background', required: false,
      description: 'GPT Image models only; transparent requires PNG or WebP.',
      options: { options: ['auto', 'opaque', 'transparent'].map((value) => ({ label: value, value })) } }),
    outputFormat: Property.StaticDropdown({ displayName: 'Output format', required: false,
      description: 'Optional; GIF is available only for GPT Image 2.6 models.',
      options: { options: ['png', 'jpeg', 'webp', 'gif'].map((value) => ({ label: value, value })) } }),
    inputFidelity: Property.StaticDropdown({ displayName: 'Input fidelity', required: false,
      description: 'Optional; supported for GPT Image 1 and 1.5.',
      options: { options: ['low', 'high'].map((value) => ({ label: value, value })) } }),
    complexity: Property.StaticDropdown({ displayName: 'Composition complexity', required: false,
      description: 'Optional; GPT Image 2.6 only.',
      options: { options: ['low', 'medium', 'high'].map((value) => ({ label: value, value })) } }),
    markupUrl: Property.ShortText({ displayName: 'Annotation PNG URL', required: false,
      description: 'Optional GPT Image 2.6 transparent PNG annotation, matching the first reference image dimensions; not available for GIF.',
    }),
    frameCount: Property.Number({ displayName: 'GIF frame count', required: false,
      description: 'Optional 2–16; only for GIF output.' }),
    frameDurationMs: Property.Number({ displayName: 'GIF frame duration (ms)', required: false,
      description: 'Optional 20–655350 ms; only for GIF output.' }),
    outputCompression: Property.Number({ displayName: 'Output compression', required: false,
      description: 'Optional 0–100; only for JPEG or WebP output.' }),
  },
  async run(context) {
    const values = context.propsValue;
    const prompt = typeof values.prompt === 'string' ? values.prompt.trim() : '';
    const model = typeof values.model === 'string' ? values.model.trim() : '';
    if (!prompt) throw new Error('Enter edit instructions.');
    if (!model) throw new Error('Choose an editing model explicitly.');
    const promptLength = Array.from(prompt).length;
    if ((model === 'dall-e-2' && promptLength > 1000) ||
        (model.startsWith('gpt-image-') && promptLength > 32000)) {
      throw new Error('The edit instructions exceed the selected model limit.');
    }
    const images = referenceImages(values.imageUrls);
    if (model === 'dall-e-2' && images.length !== 1) throw new Error('DALL-E 2 accepts one reference image.');
    const count = values.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 10 || (model === 'dall-e-3' && count !== 1)) {
      throw new Error('Choose 1–10 images; DALL-E 3 supports one.');
    }
    const size = values.size?.trim();
    if (size && !/^(auto|\d+x\d+)$/.test(size)) throw new Error('Size must use auto or WIDTHxHEIGHT.');
    const quality = values.quality?.trim();
    if (quality && !supportsExplicitQuality(model, quality, 'edit')) {
      throw new Error('This quality is not supported by the selected editing model.');
    }
    const background = optionalChoice(values.background, ['auto', 'opaque', 'transparent'], 'background');
    const format = optionalChoice(values.outputFormat, ['png', 'jpeg', 'webp', 'gif'], 'output format');
    const fidelity = optionalChoice(values.inputFidelity, ['low', 'high'], 'input fidelity');
    const complexity = optionalChoice(values.complexity, ['low', 'medium', 'high'], 'complexity');
    const is26 = /^gpt-image-2\.6-(flare|sunburst)(?::(?:reverse|official))?$/.test(model);
    if (background && !model.startsWith('gpt-image-')) throw new Error('Background is supported for GPT Image models.');
    if (background === 'transparent' && format && !['png', 'webp'].includes(format)) {
      throw new Error('Transparent backgrounds require PNG or WebP output.');
    }
    if (fidelity && !['gpt-image-1', 'gpt-image-1.5'].includes(model)) {
      throw new Error('Input fidelity is supported for GPT Image 1 and 1.5.');
    }
    if ((complexity || format === 'gif' || values.markupUrl) && !is26) {
      throw new Error('Complexity, GIF and annotation are supported for GPT Image 2.6 models.');
    }
    if (values.markupUrl && format === 'gif') throw new Error('Annotation cannot be combined with GIF output.');
    const markup = values.markupUrl ? httpsUrl(values.markupUrl, 'the annotation image') : undefined;
    for (const [value, min, max, label] of [
      [values.frameCount, 2, 16, 'GIF frame count'],
      [values.frameDurationMs, 20, 655350, 'GIF frame duration'],
      [values.outputCompression, 0, 100, 'output compression'],
    ] as const) {
      if (value !== undefined && value !== null && (!Number.isInteger(value) || value < min || value > max)) {
        throw new Error('Choose a valid ' + label + '.');
      }
    }
    if ((values.frameCount != null || values.frameDurationMs != null) && format !== 'gif') {
      throw new Error('Frame options require GIF output.');
    }
    if (values.outputCompression != null && !['jpeg', 'webp'].includes(format ?? '')) {
      throw new Error('Output compression requires JPEG or WebP.');
    }
    const body: Record<string, unknown> = {
      image: images.length === 1 ? images[0] : images, prompt, model, n: count, async: true, response_format: 'url',
    };
    if (quality) body.quality = quality;
    if (size) body.size = size;
    if (background) body.background = background;
    if (format) body.output_format = format;
    if (fidelity) body.input_fidelity = fidelity;
    if (complexity) body.complexity = complexity;
    if (markup) body.markup = markup;
    if (values.frameCount != null) body.frame_count = values.frameCount;
    if (values.frameDurationMs != null) body.frame_duration_ms = values.frameDurationMs;
    if (values.outputCompression != null) body.output_compression = values.outputCompression;
    const response = await gptImageClient.post({ token: context.auth.secret_text, path: '/openai/images/edits', body });
    const taskId = gptImageClient.taskIdFromSubmission(response);
    if (!taskId) throw new Error('No task ID was returned. Inspect request history before submitting again.');
    return { task_id: taskId, status: 'pending', success: false };
  },
});
