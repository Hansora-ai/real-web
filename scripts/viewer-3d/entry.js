// Hansora 3D viewer: the interactive model preview of Hansora Photo to 3D (ChatGPT card and /3d-viewer.html).
// Built into one classic script, public/vendor/hansora-3d-viewer.js, by scripts/viewer-3d/build.mjs (three.js).
//   window.Hansora3D.mount(container, { url, format }) → Promise<{ dispose() }>
// Formats: glb, usdz, usd, stl, obj (with its .mtl and textures next to it), fbx, 3mf.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Box3, Vector3, Mesh, MeshStandardMaterial, HemisphereLight, DirectionalLight,
  PMREMGenerator, SRGBColorSpace, ACESFilmicToneMapping, ImageLoader, ImageBitmapLoader, FileLoader, Group, Color,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { USDLoader } from 'three/addons/loaders/USDLoader.js';

// Textures packed inside a model are opened by the loaders through blob: links. Some pages (the ChatGPT card) do not
// allow loading blob: links, so those textures are read straight from their Blob instead, without a link.
const blobs = new Map();
const createObjectURL = URL.createObjectURL.bind(URL);
const revokeObjectURL = URL.revokeObjectURL.bind(URL);
URL.createObjectURL = (object) => { const url = createObjectURL(object); if (object instanceof Blob) blobs.set(url, object); return url; };
URL.revokeObjectURL = (url) => { blobs.delete(url); revokeObjectURL(url); };
const resolved = (loader, url) => loader.manager.resolveURL(loader.path !== undefined && loader.path !== '' && !/^(blob:|data:|https?:)/.test(url) ? loader.path + url : url);
async function bitmapOf(blob, options) {
  try { return await createImageBitmap(blob, options || {}); } catch { return createImageBitmap(blob); }
}
const imageLoad = ImageLoader.prototype.load;
ImageLoader.prototype.load = function (url, onLoad, onProgress, onError) {
  const blob = blobs.get(resolved(this, url));
  if (!blob) return imageLoad.call(this, url, onLoad, onProgress, onError);
  // A canvas behaves like an image for textures (it follows the texture's flipY).
  const canvas = document.createElement('canvas');
  bitmapOf(blob).then((bitmap) => {
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close?.();
    onLoad?.(canvas);
  }, (error) => onError?.(error));
  return canvas;
};
const bitmapLoad = ImageBitmapLoader.prototype.load;
ImageBitmapLoader.prototype.load = function (url, onLoad, onProgress, onError) {
  const blob = blobs.get(resolved(this, url));
  if (!blob) return bitmapLoad.call(this, url, onLoad, onProgress, onError);
  bitmapOf(blob, { ...this.options, colorSpaceConversion: 'none' }).then((bitmap) => onLoad?.(bitmap), (error) => onError?.(error));
  return undefined;
};

const folderOf = (url) => url.slice(0, url.lastIndexOf('/') + 1);
const nameOf = (url) => url.slice(url.lastIndexOf('/') + 1);
const plain = () => new MeshStandardMaterial({ color: 0xc9ccd3, roughness: 0.55, metalness: 0.05 });

async function loadObject(url, format) {
  switch (format) {
    case 'glb': case 'gltf': return (await new GLTFLoader().loadAsync(url)).scene;
    case 'stl': {
      const geometry = await new STLLoader().loadAsync(url);
      geometry.computeVertexNormals();
      const colours = geometry.hasColors && geometry.attributes.color;
      const material = plain();
      if (colours) material.vertexColors = true;
      return new Mesh(geometry, material);
    }
    case 'obj': {
      const text = await new FileLoader().loadAsync(url);
      const loader = new OBJLoader();
      const library = /^mtllib\s+(.+?)\s*$/m.exec(text)?.[1];
      if (library) {
        try {
          const materials = await new MTLLoader().setPath(folderOf(url)).loadAsync(library);
          materials.preload();
          loader.setMaterials(materials);
        } catch { /* shape only */ }
      }
      const object = loader.parse(text);
      if (!library) object.traverse((node) => { if (node.isMesh) node.material = plain(); });
      return object;
    }
    case 'fbx': return new FBXLoader().setPath(folderOf(url)).loadAsync(nameOf(url));
    case '3mf': return new ThreeMFLoader().loadAsync(url);
    case 'usd': case 'usdz': case 'usda': case 'usdc': return new USDLoader().loadAsync(url);
    default: throw new Error('format_not_supported');
  }
}

export async function mount(container, { url, format, autoRotate = true } = {}) {
  const type = String(format || (/\.([a-z0-9]+)(?:$|\?)/i.exec(url || '')?.[1]) || '').toLowerCase();
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  canvas.setAttribute('aria-label', 'Interactive 3D model: drag to turn, pinch or scroll to zoom');
  container.appendChild(canvas);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new HemisphereLight(0xffffff, 0x445566, 0.6));
  const sun = new DirectionalLight(0xffffff, 1.4); sun.position.set(3, 5, 4); scene.add(sun);
  const camera = new PerspectiveCamera(40, 1, 0.01, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.autoRotate = autoRotate; controls.autoRotateSpeed = 1.6; controls.enablePan = false;
  controls.addEventListener('start', () => { controls.autoRotate = false; });

  let frame = 0, disposed = false;
  const size = () => {
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix();
  };
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : null;
  observer?.observe(container);
  size();
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    controls.dispose(); pmrem.dispose(); renderer.dispose();
    canvas.remove();
  };
  try {
    const object = await loadObject(url, type);
    if (disposed) return { dispose };
    const holder = new Group(); holder.add(object);
    const box = new Box3().setFromObject(holder);
    if (box.isEmpty()) throw new Error('model_empty');
    const center = box.getCenter(new Vector3()), extent = box.getSize(new Vector3());
    object.position.sub(center);
    const radius = Math.max(extent.length() / 2, 1e-3);
    const distance = radius / Math.sin((camera.fov * Math.PI) / 360) * 1.05;
    camera.near = distance / 100; camera.far = distance * 100; camera.updateProjectionMatrix();
    camera.position.set(distance * 0.55, distance * 0.3, distance * 0.78);
    controls.minDistance = distance * 0.25; controls.maxDistance = distance * 4;
    controls.target.set(0, 0, 0); controls.update();
    scene.add(holder);
    const draw = () => { if (disposed) return; frame = requestAnimationFrame(draw); controls.update(); renderer.render(scene, camera); };
    draw();
    return { dispose, setBackground: (colour) => { scene.background = colour ? new Color(colour) : null; } };
  } catch (error) {
    dispose();
    throw error;
  }
}

window.Hansora3D = { mount, version: 1 };
