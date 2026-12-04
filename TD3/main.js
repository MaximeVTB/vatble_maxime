import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Clé API restcountries
const API_KEY = 'rc_live_9a5c5e8f5bbe4d70bcf0414ab1d3970b';

// Pays à afficher
const PAYS = ['france', 'canada', 'brazil', 'japan', 'australia', 'egypt', 'india'];

const RAYON = 1;

// 1. Scène, cam, light, render
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 4);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 1.5));
const dirLight = new THREE.DirectionalLight(0xffffff, 1);
dirLight.position.set(5, 3, 5);
scene.add(dirLight);

const controls = new OrbitControls(camera, renderer.domElement);

// 2. Sphère + texture
const textureTerre = new THREE.TextureLoader().load(
  'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_atmos_2048.jpg'
);
textureTerre.colorSpace = THREE.SRGBColorSpace;

const terre = new THREE.Mesh(
  new THREE.SphereGeometry(RAYON, 64, 64),
  new THREE.MeshStandardMaterial({ map: textureTerre })
);
scene.add(terre);

// 4. Conversion Lat/Lon
function latLonToXYZ(lat, lon, rayon) {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  const x = -rayon * Math.sin(phi) * Math.cos(theta);
  const y = rayon * Math.cos(phi);
  const z = rayon * Math.sin(phi) * Math.sin(theta);
  return new THREE.Vector3(x, y, z);
}

// 5. user position and add a red circle
function ajouterMaPosition() {
  if (!navigator.geolocation) {
    console.log('Géolocalisation non supportée');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      console.log('Ma position :', lat, lon);

      const marqueur = new THREE.Mesh(
        new THREE.SphereGeometry(0.02, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xff0000 })
      );
      marqueur.position.copy(latLonToXYZ(lat, lon, RAYON));
      terre.add(marqueur);
    },
    (err) => console.log('Erreur géolocalisation :', err.message)
  );
}

// 6. country position and flag
function ajouterDrapeau(lat, lon, urlDrapeau) {
  const texture = new THREE.TextureLoader().load(urlDrapeau);
  texture.colorSpace = THREE.SRGBColorSpace;

  const drapeau = new THREE.Mesh(
    new THREE.PlaneGeometry(0.12, 0.08),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
  );

  // add z offset to not have z-fighting
  const position = latLonToXYZ(lat, lon, RAYON + 0.02);
  drapeau.position.copy(position);
  drapeau.lookAt(position.clone().multiplyScalar(2));
  terre.add(drapeau);
}

function chargerPays(nom) {
  fetch('https://api.restcountries.com/countries/v5?q=' + nom, {
    headers: { 'Authorization': 'Bearer ' + API_KEY }
  })
    .then((response) => response.json())
    .then((data) => {
      const pays = data.data.objects[0];
      const { lat, lng } = pays.coordinates;
      console.log(pays.names.common, lat, lng);
      ajouterDrapeau(lat, lng, pays.flag.url_png);
    })
    .catch((err) => console.log('Erreur API pour ' + nom + ' :', err));
}

ajouterMaPosition();
PAYS.forEach(chargerPays);

// animation for earth rotation and control
function animate() {
  // Rotation de la terre
  //terre.rotation.y += 0.001;
  controls.update();
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
