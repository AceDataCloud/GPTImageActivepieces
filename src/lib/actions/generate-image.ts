import { createAction, Property } from '@activepieces/pieces-framework';

import { gptImageAuth } from '../auth';
import { gptImageClient } from '../common/client';
import { imageCatalogOptions, supportsExplicitQuality } from '../common/catalog';

export const generateImage = createAction({
  name: 'generate_image',
  displayName: 'Create GPT Image task',
  description: 'Submit one image generation and return its task ID. This action does not wait for the final image.',
  auth: gptImageAuth,
  props: {
    prompt: Property.LongText({
      displayName: 'Image description',
      description: 'Describe the image. Use Get GPT Image task with the returned task ID to check the result.',
      required: true,
    }),
    model: Property.Dropdown({
      auth: undefined,
      displayName: 'Model',
      description: 'Current image-generation models from Ace Data Cloud, including supported compatibility aliases.',
      required: true,
      defaultValue: 'gpt-image-2',
      refreshers: [],
      options: async () => imageCatalogOptions('model'),
    }),
    quality: Property.Dropdown({
      auth: undefined,
      displayName: 'Quality',
      description: 'Optional: leave empty to let the API use this model’s default. DALL-E 2 accepts standard; DALL-E 3 accepts standard or hd.',
      required: false,
      refreshers: ['model'],
      options: async ({ model }) => imageCatalogOptions('quality', model),
    }),
    size: Property.ShortText({
      displayName: 'Size',
      description: 'WIDTHxHEIGHT, such as 1024x1024, or auto. Read current model limits before using a custom size.',
      required: true,
      defaultValue: '1024x1024',
    }),
    count: Property.Number({
      displayName: 'Image count',
      description: 'Each generated image is billed. Choose a whole number from 1 to 10; DALL-E 3 requires 1.',
      required: true,
      defaultValue: 1,
    }),
    background: Property.StaticDropdown({
      displayName: 'Background',
      description: 'Optional for GPT Image. Transparency requires PNG or WebP.',
      required: false,
      options: { options: ['auto', 'opaque', 'transparent'].map((value) => ({ label: value, value })) },
    }),
    outputFormat: Property.StaticDropdown({
      displayName: 'Output format',
      description: 'Optional for GPT Image. GIF is available for GPT Image 2.6 Flare and Sunburst.',
      required: false,
      options: { options: ['png', 'jpeg', 'webp', 'gif'].map((value) => ({ label: value, value })) },
    }),
    outputCompression: Property.Number({
      displayName: 'Output compression',
      description: 'Optional whole number from 0 to 100. Choose JPEG or WebP first.',
      required: false,
    }),
  },
  async run(context) {
    const { prompt, model, quality, size, count, background, outputFormat } = context.propsValue;
    const compression = context.propsValue.outputCompression;
    if (!prompt.trim()) {
      throw new Error('An image description is required.');
    }
    if (typeof model !== 'string' || !model.trim()) {
      throw new Error('Choose a model explicitly.');
    }
    const explicitQuality = quality?.trim();
    if (explicitQuality && !supportsExplicitQuality(model, explicitQuality)) {
      throw new Error('This quality is not supported by the selected model. Choose a listed quality or leave it empty for the model default.');
    }
    if (!/^(auto|\d+x\d+)$/.test(size)) {
      throw new Error('Size must use auto or WIDTHxHEIGHT, such as 1024x1024.');
    }
    if (!Number.isInteger(count) || count < 1 || count > 10) {
      throw new Error('Image count must be a whole number from 1 to 10.');
    }
    if (model === 'dall-e-3' && count !== 1) {
      throw new Error('DALL-E 3 supports one image per request.');
    }
    if (background && !['auto', 'opaque', 'transparent'].includes(background)) {
      throw new Error('Choose a supported background.');
    }
    if (outputFormat && !['png', 'jpeg', 'webp', 'gif'].includes(outputFormat)) {
      throw new Error('Choose a supported output format.');
    }
    if ((background || outputFormat || compression != null) && !model.startsWith('gpt-image-')) {
      throw new Error('Background, output format, and compression are available for GPT Image models.');
    }
    if (outputFormat === 'gif' && !/^gpt-image-2\.6-(flare|sunburst)(?::(?:reverse|official))?$/.test(model)) {
      throw new Error('GIF is available for GPT Image 2.6 Flare and Sunburst.');
    }
    if (background === 'transparent' && outputFormat && !['png', 'webp'].includes(outputFormat)) {
      throw new Error('Transparent backgrounds require PNG or WebP.');
    }
    if (compression != null && (!Number.isInteger(compression) || compression < 0 || compression > 100)) {
      throw new Error('Output compression must be a whole number from 0 to 100.');
    }
    if (compression != null && !['jpeg', 'webp'].includes(outputFormat ?? '')) {
      throw new Error('Output compression requires JPEG or WebP.');
    }
    const response = await gptImageClient.post({
      token: context.auth.secret_text,
      path: '/openai/images/generations',
      body: {
        model,
        prompt,
        ...(explicitQuality ? { quality: explicitQuality } : {}),
        size,
        n: count,
        ...(background ? { background } : {}),
        ...(outputFormat ? { output_format: outputFormat } : {}),
        ...(compression != null ? { output_compression: compression } : {}),
        async: true,
      },
    });
    const taskId = gptImageClient.taskIdFromSubmission(response);
    if (!taskId) {
      throw new Error('No task ID was returned. Inspect request history before submitting again.');
    }
    return { task_id: taskId, status: 'pending', success: false };
  },
});
