// The steps that need ffmpeg or sharp. They cannot run in a Worker, so scripts/build-cloudflare-worker.mjs makes the
// Worker ask the container (cloudflare/container/) for just that step. The functions around them stay in the Worker.
// file: where the step lives. tasks: the names other code calls. Everything sent and returned is plain data.
export const HEAVY_FILES = {
  'lib/henshin/server-media.cjs': { tasks: ['normalizeUpload', 'normalizeUploads', 'inspectVideo', 'prepareSource', 'restoreSoundtrack'] },
  'lib/henshin/inspect.cjs': { tasks: ['inspect'] },
  'lib/reapi/launch.cjs': { tasks: ['inspectReferences'] },
  'lib/hansora-mcp/file-inputs.mjs': { tasks: ['convertImageForProviders'] },
};
// Functions that work with whole files from start to end run in the container completely.
export const HEAVY_FUNCTIONS = ['run-upscale', 'audio-production-background', 'henshin-finish-background'];

// Files travel as { $bytes }.
export const encode = (value) => JSON.stringify(value, function replace(key) {
  const raw = this[key];
  if (raw instanceof Uint8Array) return { $bytes: Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('base64') };
  return raw;
});
export const decode = (text) => JSON.parse(text, (key, value) => (typeof value?.$bytes === 'string' ? Buffer.from(value.$bytes, 'base64') : value));

const ERROR_FIELDS = ['code', 'status', 'permanent'];
export const packError = (error) => ({ message: String(error?.message || error), ...Object.fromEntries(ERROR_FIELDS.filter((name) => error?.[name] !== undefined).map((name) => [name, error[name]])) });

// Runs a step where ffmpeg is available. The answer also carries the arguments back: inspectReferences() replaces
// the addresses in the list it was given.
export async function runTask(load, { file, task, args }) {
  if (!HEAVY_FILES[file]?.tasks.includes(task)) throw new Error('Unknown task.');
  const loaded = await load(file);
  const result = await (loaded[task] || loaded.default[task])(...args);
  return { result, args: args.map((value) => (Array.isArray(value) ? value : null)) };
}

// The same step called from the Worker.
export function remoteTask(file, task) {
  return async (...args) => {
    const response = await globalThis.hansoraHeavy('/task', { method: 'POST', headers: { 'content-type': 'application/json' }, body: encode({ file, task, args }) });
    const answer = decode(await response.text());
    if (answer.error) { const { message, ...fields } = answer.error; throw Object.assign(new Error(message), fields); }
    args.forEach((value, index) => { if (Array.isArray(value) && answer.args[index]) value.splice(0, value.length, ...answer.args[index]); });
    return answer.result;
  };
}

// The file as the Worker gets it: the original code, with these steps asked from the container.
export function workerSource(file, source) {
  const { tasks } = HEAVY_FILES[file];
  const module = file.endsWith('.mjs');
  const client = '../cloudflare/heavy-tasks.mjs';
  for (const task of tasks) if (!new RegExp(`(?:async )?function ${task}\\s*\\(`).test(source)) throw new Error(`${file}: ${task}() not found, so it cannot be moved to the container.`);
  const core = /const createCore=require\('[^']*ffmpeg-core\.js'\);/;
  if (/ffmpeg-core\.js'\)/.test(source) && !core.test(source)) throw new Error(`${file}: the video tool is loaded in a new way.`);
  const light = source.replace(core, "const createCore=()=>{throw Error('This step runs in the container.');};");
  if (module) return `import { remoteTask as $remote } from '${client}';\n${light}\n${tasks.map((task) => `${task} = $remote('${file}', '${task}');`).join('\n')}\n`;
  return `${light}\n{ const { remoteTask } = require('${client}');\n${tasks.map((task) => `${task} = module.exports.${task} = remoteTask('${file}', '${task}');`).join('\n')} }\n`;
}
