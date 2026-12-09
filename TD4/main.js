import * as THREE from 'three';

const info = document.getElementById('info');

// Objets à placer autour de la 1re position GPS (en mètres : est, nord)
const OBJETS = [
  { nom: 'Cube',   est: 0,   nord: 20,  geo: new THREE.BoxGeometry(3, 3, 3),          couleur: 0x00ff00 },
  { nom: 'Sphère', est: 20,  nord: 0,   geo: new THREE.SphereGeometry(2, 32, 32),     couleur: 0x0088ff },
  { nom: 'Tore',   est: 0,   nord: -20, geo: new THREE.TorusGeometry(2, 0.7, 16, 48), couleur: 0xff0000 },
  { nom: 'Cône',   est: -20, nord: 0,   geo: new THREE.ConeGeometry(2, 4, 32),        couleur: 0xffaa00 },
];

// 1. Scène, cam, light, render (fond transparent pour voir la vidéo derrière)
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 1.5));
const dirLight = new THREE.DirectionalLight(0xffffff, 1);
dirLight.position.set(5, 10, 5);
scene.add(dirLight);

// 2. Conversion lat/lon -> mètres autour d'une origine (repère three : +x = est, -z = nord)
let origine = null;
function latLonToXYZ(lat, lon) {
  const x = (lon - origine.lon) * 111320 * Math.cos(THREE.MathUtils.degToRad(origine.lat));
  const z = -(lat - origine.lat) * 110540;
  return new THREE.Vector3(x, 0, z);
}

// 3. Géolocalisation : à la 1re position on crée les objets, ensuite la caméra suit le GPS
function demarrerGPS() {
  navigator.geolocation.watchPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;

      if (!origine) {
        origine = { lat, lon };
        OBJETS.forEach((o) => {
          // Chaque objet reçoit de vraies coordonnées GPS
          o.lat = lat + o.nord / 110540;
          o.lon = lon + o.est / (111320 * Math.cos(THREE.MathUtils.degToRad(lat)));
          o.mesh = new THREE.Mesh(o.geo, new THREE.MeshStandardMaterial({ color: o.couleur }));
          o.mesh.position.copy(latLonToXYZ(o.lat, o.lon));
          scene.add(o.mesh);
          console.log(o.nom, o.lat, o.lon);
        });
      }

      camera.position.copy(latLonToXYZ(lat, lon));
    },
    (err) => (info.textContent = 'Erreur GPS : ' + err.message),
    { enableHighAccuracy: true }
  );
}

// 4. Orientation du téléphone -> rotation de la caméra (formule de l'ancien DeviceOrientationControls)
let alpha = 0, beta = 90, gamma = 0, cap = 0;
function surOrientation(e) {
  if (e.webkitCompassHeading !== undefined) {
    cap = e.webkitCompassHeading; // iOS : cap boussole
    alpha = 360 - cap;
  } else {
    alpha = e.alpha || 0;
    cap = (360 - alpha) % 360;
  }
  beta = e.beta || 0;
  gamma = e.gamma || 0;
}

const euler = new THREE.Euler();
const qRedresse = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -90° autour de X
const axeZ = new THREE.Vector3(0, 0, 1);
const qEcran = new THREE.Quaternion();
function orienterCamera() {
  const d = THREE.MathUtils.degToRad;
  euler.set(d(beta), d(alpha), -d(gamma), 'YXZ');
  camera.quaternion.setFromEuler(euler);
  camera.quaternion.multiply(qRedresse);
  camera.quaternion.multiply(qEcran.setFromAxisAngle(axeZ, -d(screen.orientation?.angle || 0)));
}

// 5. Démarrage au clic (obligatoire pour la caméra et l'orientation sur iOS)
document.getElementById('start').addEventListener('click', async (e) => {
  e.target.remove();

  try {
    const flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    document.getElementById('video').srcObject = flux;
  } catch (err) {
    info.textContent = 'Erreur caméra : ' + err.message;
  }

  if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    await DeviceOrientationEvent.requestPermission(); // iOS
  }
  // Android : 'deviceorientationabsolute' donne alpha par rapport au nord
  const evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  window.addEventListener(evt, surOrientation);

  demarrerGPS();
});

// 6. Animation
function animate() {
  orienterCamera();
  OBJETS.forEach((o) => o.mesh && (o.mesh.rotation.y += 0.01));
  if (origine) {
    const distances = OBJETS
      .map((o) => `${o.nom} ${camera.position.distanceTo(o.mesh.position).toFixed(0)} m`)
      .join(' · ');
    info.textContent = `Cap : ${cap.toFixed(1)}° — ${distances}`;
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
