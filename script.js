// --- INITIALIZATION ---
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 20000);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gameCanvas'), antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);

// --- AUDIO ENGINE ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const masterGain = audioCtx.createGain();
masterGain.connect(audioCtx.destination);
masterGain.gain.value = 0.4;

function playWhoosh(volume = 0.2, pitch = 1.0) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const noiseGain = audioCtx.createGain();
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(100 * pitch, audioCtx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2000 * pitch, audioCtx.currentTime + 0.3);
    osc.type = 'sawtooth';
    osc.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(masterGain);
    noiseGain.gain.setValueAtTime(0, audioCtx.currentTime);
    noiseGain.gain.linearRampToValueAtTime(volume, audioCtx.currentTime + 0.1);
    noiseGain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.4);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.5);
}

function startMusic() {
    const sequence = [110, 123, 146, 164]; 
    setInterval(() => {
        if (!gameStarted || isDead) return;
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(sequence[Math.floor(Date.now()/250) % 4], audioCtx.currentTime);
        g.gain.setValueAtTime(0.04, audioCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.6);
        osc.connect(g);
        g.connect(masterGain);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.6);
    }, 250);
}

// --- PHYSICS ---
const world = new CANNON.World();
world.gravity.set(0, -60, 0); 

let playerBaseSpeed = -80;
let isDead = false;
let gameStarted = false;
let grounded = false;
let laserFrequency = 0.04;
let highScore = localStorage.getItem('neonRecord') || 0;
document.getElementById('record').innerText = `RECORD: ${highScore}m`;

const rings = [];
const mountains = [];
const lasers = [];

// --- PLAYER ---
const ballGroup = new THREE.Group();
scene.add(ballGroup);
const coreMesh = new THREE.Mesh(
    new THREE.SphereGeometry(3.5, 32, 32), 
    new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 0.5, metalness: 0.8 })
);
ballGroup.add(coreMesh);
const r1 = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.15, 16, 100), new THREE.MeshBasicMaterial({ color: 0xff00ff }));
const r2 = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.15, 16, 100), new THREE.MeshBasicMaterial({ color: 0x00ffff }));
r2.rotation.x = Math.PI/2;
ballGroup.add(r1); ballGroup.add(r2);

const sphereBody = new CANNON.Body({ mass: 12, shape: new CANNON.Sphere(3.5), angularDamping: 0.1 });
world.addBody(sphereBody);

// --- WORLD ---
function createBlock(z) {
    const geo = new THREE.BoxGeometry(140, 1, 100);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x030303 }));
    mesh.position.set(0, -1, z);
    scene.add(mesh);
    const grid = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xff00ff, transparent: true, opacity: 0.2 }));
    grid.position.copy(mesh.position);
    scene.add(grid);

    if (Math.abs(z) % 600 === 0 && z < -400) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(16, 2, 16, 32), new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true }));
        ring.position.set((Math.random() - 0.5) * 90, 10, z - 50);
        scene.add(ring);
        rings.push(ring);
    }
}
for (let i = 0; i < 200; i++) createBlock(-i * 100);

const floor = new CANNON.Body({ mass: 0 });
floor.addShape(new CANNON.Box(new CANNON.Vec3(1000, 1, 100000)));
floor.position.set(0, -1, -50000);
world.addBody(floor);

// --- HAZARDS (SHORTER & LOWER) ---
function spawnBeam() {
    const thickness = 1.5;
    const length = 110; 
    const geo = new THREE.CylinderGeometry(thickness, thickness, length, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const beam = new THREE.Mesh(geo, mat);
    const spawnZ = sphereBody.position.z - 2800;
    
    // Height strictly capped between 2m and 10m
    const height = 2 + Math.random() * 8; 
    
    beam.position.set((Math.random() - 0.5) * 120, height, spawnZ);
    beam.rotation.x = Math.PI / 2;
    beam.userData = { speed: 8.5, length: length, thickness: thickness, playedWhoosh: false }; 
    scene.add(beam);
    lasers.push(beam);
}

// --- SYSTEM RESET ---
function hardReset() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (!gameStarted) startMusic();
    
    isDead = false; 
    gameStarted = true; 
    playerBaseSpeed = -80;
    laserFrequency = 0.04;

    sphereBody.position.set(0, 5, 0);
    sphereBody.velocity.set(0,0,0);
    sphereBody.angularVelocity.set(0,0,0);
    
    lasers.forEach(l => scene.remove(l));
    lasers.length = 0;
    
    document.getElementById('overlay').style.display = 'none';
    document.getElementById('start-screen').style.display = 'none';
}

document.getElementById('start-screen').addEventListener('mousedown', hardReset);
document.getElementById('restart-btn').addEventListener('mousedown', (e) => {
    e.stopPropagation();
    hardReset();
});

// --- CONTROLS ---
const keys = { a: false, d: false };
window.addEventListener('keydown', (e) => {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const k = e.key.toLowerCase();
    if (k === 'a') keys.a = true;
    if (k === 'd') keys.d = true;
    if (e.code === 'Space' && grounded) { sphereBody.velocity.y = 45; grounded = false; }
});
window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'a') keys.a = false;
    if (k === 'd') keys.d = false;
});
sphereBody.addEventListener("collide", () => { grounded = true; });

// --- ENVIRONMENT ---
for (let i = 0; i < 25; i++) {
    const mt = new THREE.Mesh(new THREE.ConeGeometry(300, 500, 4), new THREE.MeshBasicMaterial({ color: 0x220044, wireframe: true }));
    mt.position.set(i % 2 === 0 ? -750 : 750, 200, -i * 800);
    scene.add(mt);
    mountains.push(mt);
}

// --- RENDER LOOP ---
function animate() {
    requestAnimationFrame(animate);
    if (!gameStarted || isDead) return;

    world.step(1/60);
    sphereBody.velocity.z = playerBaseSpeed;

    if (keys.a) sphereBody.angularVelocity.z = 12;
    else if (keys.d) sphereBody.angularVelocity.z = -12;
    else sphereBody.angularVelocity.z *= 0.9;
    sphereBody.velocity.x = -sphereBody.angularVelocity.z * 4;

    ballGroup.position.copy(sphereBody.position);
    coreMesh.rotation.x += sphereBody.velocity.z * 0.005;
    r1.rotation.y += 0.2; r2.rotation.z += 0.2;

    if (Math.random() < laserFrequency) spawnBeam();
    lasers.forEach((beam, i) => {
        beam.position.z += beam.userData.speed; 
        if (!beam.userData.playedWhoosh && Math.abs(beam.position.z - ballGroup.position.z) < 120) {
            playWhoosh(0.12, 1.0);
            beam.userData.playedWhoosh = true;
        }

        const dx = ballGroup.position.x - beam.position.x;
        const dy = ballGroup.position.y - beam.position.y;
        const dz = ballGroup.position.z - beam.position.z;
        const distXY = Math.sqrt(dx*dx + dy*dy);

        if (distXY < (beam.userData.thickness + 4.5) && Math.abs(dz) < (beam.userData.length / 2)) {
            isDead = true;
            const finalDist = Math.floor(Math.abs(sphereBody.position.z));
            if (finalDist > highScore) {
                highScore = finalDist;
                localStorage.setItem('neonRecord', highScore);
                document.getElementById('record').innerText = `RECORD: ${highScore}m`;
            }
            document.getElementById('final-score').innerText = `DISTANCE: ${finalDist}m`;
            document.getElementById('overlay').style.display = 'flex';
        }
        if (beam.position.z > ballGroup.position.z + 500) { scene.remove(beam); lasers.splice(i, 1); }
    });

    rings.forEach((ring, i) => {
        if (ballGroup.position.distanceTo(ring.position) < 22) {
            playerBaseSpeed -= 55;
            laserFrequency += 0.004;
            scene.remove(ring); rings.splice(i, 1);
            playWhoosh(0.5, 0.5); 
        }
    });

    camera.position.set(sphereBody.position.x * 0.5, 25, sphereBody.position.z + 75);
    camera.lookAt(sphereBody.position.x, 8, sphereBody.position.z - 50);
    mountains.forEach(mt => { if (camera.position.z < mt.position.z - 2500) mt.position.z -= 15000; });

    document.getElementById('monster-ui').innerText = `VELOCITY: ${Math.abs(playerBaseSpeed).toFixed(0)}u`;
    document.getElementById('score').innerText = `DISTANCE: ${Math.floor(Math.abs(sphereBody.position.z))}m`;
    renderer.render(scene, camera);
}
animate();