// Whether a listed Meshy task is proven to be the task of one request.

import { expect, test } from 'bun:test';
import { echoIdentity, echoMismatch } from './meshy-echo.ts';

test('another value of a field the request sent is another request; an upload is not compared', () => {
  const body = { prompt: 'a grey wolf', ai_model: 'latest' };
  expect(echoMismatch({ id: 'x', prompt: 'a red dragon' }, body)).toContain('a red dragon');
  expect(echoMismatch({ id: 'x', ...body }, body)).toBeUndefined();
  expect(echoMismatch({ id: 'x' }, body)).toBeUndefined();
  const upload = { image_url: 'data:image/png;base64,AA' };
  expect(echoMismatch({ id: 'x', image_url: 'https://cdn/y.png' }, upload)).toBeUndefined();
  expect(echoIdentity({ id: 'x', image_url: 'https://cdn/y.png' }, upload)).toBe(false);
});

test('a task is this request’s only when it echoes all that names it', () => {
  const anim = { rig_task_id: 'r-1', action_ids: [1, 2] };
  expect(echoIdentity({ id: 'x', ...anim }, anim)).toBe(true);
  expect(echoMismatch({ id: 'x', rig_task_id: 'r-1', action_ids: [3] }, anim)).toContain(
    'action_ids',
  );
  expect(echoIdentity({ id: 'x', rig_task_id: 'r-1' }, anim)).toBe(false);
  // The same prompt on another mesh: the upload comes back as a URL that says nothing.
  const retexture = { text_style_prompt: 'rust', model_url: 'data:model/gltf-binary;base64,AA' };
  const theirs = { id: 'x', text_style_prompt: 'rust', model_url: 'https://cdn/y.glb' };
  expect(echoIdentity(theirs, retexture)).toBe(false);
  const refine = { id: 'x', prompt: 'a wolf', preview_task_id: 'p-1' };
  expect(echoMismatch(refine, { prompt: 'a wolf' })).toContain('preview_task_id');
});
