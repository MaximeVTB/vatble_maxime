import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TEXTURES = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/';

// Scène + caméra + light + renderer
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111122);
scene.fog = new THREE.Fog(0x111122, 5, 20); // brouillard

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 2, 6);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 1));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
dirLight.position.set(3, 5, 4);
scene.add(dirLight);

// Repère d'axes
scene.add(new THREE.AxesHelper(5));

const loader = new THREE.TextureLoader();

// Objet générique texturé : un cube
const textureCaisse = loader.load(TEXTURES + 'textures/crate.gif');
textureCaisse.colorSpace = THREE.SRGBColorSpace;
const cube = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ map: textureCaisse })
);
cube.position.x = -2;
scene.add(cube);

// Une sphère texturée (terre)
const textureTerre = loader.load(TEXTURES + 'textures/planets/earth_atmos_2048.jpg');
textureTerre.colorSpace = THREE.SRGBColorSpace;
const sphere = new THREE.Mesh(
  new THREE.SphereGeometry(0.7, 32, 32),
  new THREE.MeshStandardMaterial({ map: textureTerre })
);
sphere.position.x = 2;
scene.add(sphere);

// Modèle 3D téléchargé (glTF) : le canard des exemples three.js
let canard = null;
new GLTFLoader().load(
  TEXTURES + 'models/gltf/Duck/glTF-Binary/Duck.glb',
  (gltf) => {
    canard = gltf.scene;
    canard.scale.setScalar(1);
    canard.position.set(0, -0.5, 0);
    scene.add(canard);
  },
  undefined,
  (err) => console.log('Erreur chargement modèle :', err)
);

// Particules (petits points qui tombent comme de la pluie)
const NB = 1000;
const positions = new Float32Array(NB * 3);
for (let i = 0; i < NB; i++) {
  positions[i * 3] = (Math.random() - 0.5) * 20;
  positions[i * 3 + 1] = Math.random() * 10;
  positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
}
const geoParticules = new THREE.BufferGeometry();
geoParticules.setAttribute('position', new THREE.BufferAttribute(positions, 3));
const particules = new THREE.Points(
  geoParticules,
  new THREE.PointsMaterial({ color: 0xaaaaff, size: 0.05 })
);
scene.add(particules);

// DeviceOrientation : bouger les objets avec le smartphone
let beta = 0;  // inclinaison avant/arrière
let gamma = 0; // inclinaison gauche/droite

function onOrientation(event) {
  beta = event.beta || 0;
  gamma = event.gamma || 0;
}

document.getElementById('btn').addEventListener('click', () => {
  // iOS demande une permission
  if (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((rep) => {
      if (rep === 'granted') window.addEventListener('deviceorientation', onOrientation);
    });
  } else {
    window.addEventListener('deviceorientation', onOrientation);
  }
});

// Animation
function animate() {
  cube.rotation.x += 0.01;
  cube.rotation.y += 0.01;
  sphere.rotation.y += 0.005;

  // Le canard suit l'orientation du téléphone
  if (canard) {
    canard.rotation.x = THREE.MathUtils.degToRad(beta) * 0.5;
    canard.rotation.z = -THREE.MathUtils.degToRad(gamma) * 0.5;
    canard.rotation.y += 0.01;
  }

  // Pluie de particules
  const pos = geoParticules.attributes.position;
  for (let i = 0; i < NB; i++) {
    let y = pos.getY(i) - 0.05;
    if (y < -2) y = 10;
    pos.setY(i, y);
  }
  pos.needsUpdate = true;

  renderer.render(scene, camera);
}
renderer.setAnimationLoop(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
