import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const info = document.getElementById('info');
const loader = new GLTFLoader();
const TAILLE = 3; // hauteur des créatures en mètres (les modèles font 1 unité)

// Créatures voxel (faites avec Blender, voir modeles/voxmon.py), placées autour de la 1re position GPS (en mètres : est, nord)
const OBJETS = [
  { nom: 'Pyrolis',   est: 0,   nord: 20 },
  { nom: 'Aquali',    est: 20,  nord: 0 },
  { nom: 'Feuillot',  est: 0,   nord: -20 },
  { nom: 'Voltichou', est: -20, nord: 0 },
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
          o.pos = latLonToXYZ(o.lat, o.lon);
          loader.load(`modeles/${o.nom}.glb`, (gltf) => {
            o.mesh = gltf.scene;
            o.mesh.scale.setScalar(TAILLE);
            o.mesh.position.copy(o.pos);
            o.cible = o.pos.clone(); // déjà "arrivé" => commence par une pause
            o.pauseFin = 0;
            o.joie = -10;
            scene.add(o.mesh);
          }, undefined, (err) => console.log('Erreur modèle ' + o.nom, err));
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

// 6. Caresses : doigt posé sur une créature pendant 1 s => saut de joie
const raycaster = new THREE.Raycaster();
let caresse = null; // { o: créature touchée, debut: temps en s }
function creatureTouchee(e) {
  const p = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(p, camera);
  return OBJETS.find((o) => o.mesh && raycaster.intersectObject(o.mesh, true).length);
}
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  const o = creatureTouchee(e);
  caresse = o ? { o, debut: horloge.elapsedTime } : null;
});
canvas.addEventListener('pointermove', (e) => {
  if (caresse && creatureTouchee(e) !== caresse.o) caresse = null; // le doigt a quitté la créature
});
canvas.addEventListener('pointerup', () => (caresse = null));
canvas.addEventListener('pointercancel', () => (caresse = null));

// 7. Animation : promenade autour de sa position GPS, pauses, sauts de joie
const RAYON_BALADE = 5; // mètres autour de la position d'origine
const VITESSE = 1;      // m/s
const horloge = new THREE.Clock();
function animate() {
  orienterCamera();
  const dt = Math.min(horloge.getDelta(), 0.1);
  const t = horloge.elapsedTime;

  if (caresse && t - caresse.debut > 1) {
    caresse.o.joie = t;
    caresse.debut = t + 1; // si on continue de caresser : un saut toutes les 2 s
  }

  OBJETS.forEach((o) => {
    const m = o.mesh;
    if (!m) return;

    if (caresse?.o === o || t < o.pauseFin) {
      // pause (ou caresse) : se tourne vers le joueur (+Z du modèle = son visage)
      m.position.y = 0;
      m.lookAt(camera.position.x, 0, camera.position.z);
    } else {
      const dir = o.cible.clone().sub(m.position).setY(0);
      if (dir.length() < 0.2) {
        // arrivé : pause de 2 à 5 s, puis nouvelle destination au hasard
        o.pauseFin = t + 2 + Math.random() * 3;
        o.cible = o.pos.clone().add(new THREE.Vector3(
          (Math.random() * 2 - 1) * RAYON_BALADE, 0, (Math.random() * 2 - 1) * RAYON_BALADE));
      } else {
        m.position.addScaledVector(dir.normalize(), VITESSE * dt);
        m.position.y = Math.abs(Math.sin(t * 10)) * 0.2; // petits pas sautillants
        m.lookAt(o.cible.x, m.position.y, o.cible.z);
      }
    }

    // saut de joie : bond de 1,5 m + un tour sur lui-même en 0,8 s
    const s = (t - o.joie) / 0.8;
    if (s < 1) {
      m.position.y = Math.sin(s * Math.PI) * 1.5;
      m.rotateY(s * Math.PI * 2);
    }
  });

  if (origine) {
    const distances = OBJETS
      .map((o) => `${o.nom} ${camera.position.distanceTo(o.mesh ? o.mesh.position : o.pos).toFixed(0)} m`)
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
