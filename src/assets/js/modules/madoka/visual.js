import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.174.0/build/three.module.js";
import WebGL from 'https://cdn.jsdelivr.net/npm/three@0.174.0/examples/jsm/capabilities/WebGL.js';
// import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Each card arrives when a set point in the review crosses the middle of the screen, so it stays with its passage
// on every screen size (measured on the original 1920x1080 layout). One stop per card:
// [text block, how far it is from that block's top to the next block's top, camera travel].
// Text blocks are the header, then every section and quote in <main>, counted from 0; adding or removing one
// before a card's block shifts that card, so update the numbers if the review gains or loses a block.
const CARD_STOPS = [
  [9, 0.2465, 5900],   // Mami: "...That's too cruel!"
  [13, 0.6827, 9000],  // Kyoko: "There is no room for regret once you wished for something"
  [16, 0.3543, 10870], // Sayaka: "Be careful what you wishes for."
  [20, 0.7415, 13980], // Homura: "If someone ever tells me..."
  [24, 0.7362, 16450], // Madoka: "The animation is rough, but purposeful."
];
// Camera travel at the bottom of the page
const END_TRAVEL = 18176;
const FOV = 75;
// Narrower screens widen the view until they can see this much to each side of centre.
const MIN_HALF_WIDTH = Math.tan(THREE.MathUtils.degToRad(30));
// Height of the poster and the character cards; each card's width follows its picture
const CARD_HEIGHT = 3;
const POSTER_DISTANCE = 3;
const POSTER_X = 2;
const POSTER_PORTRAIT_Y = -1.1;

if (WebGL.isWebGL2Available()) {

  const canvas = document.querySelector('#bg');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({ canvas });

  // A phone's 3x screen would cost far more than it shows
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.position.setZ(30);
  camera.position.setX(-3);

  renderer.render(scene, camera);

  // Torus

  const geometry = new THREE.TorusGeometry(10, 3, 16, 100);
  const material = new THREE.MeshStandardMaterial({ color: 0xff6347 });
  const torus = new THREE.Mesh(geometry, material);

  scene.add(torus);

  // Lights

  const pointLight = new THREE.PointLight(0xffffff);
  pointLight.position.set(5, 5, 5);

  const ambientLight = new THREE.AmbientLight(0xffffff);
  scene.add(pointLight, ambientLight);

  // Helpers

  // const lightHelper = new THREE.PointLightHelper(pointLight)
  // const gridHelper = new THREE.GridHelper(200, 50);
  // scene.add(lightHelper, gridHelper)

  // const controls = new OrbitControls(camera, renderer.domElement);

  /*function addStar() {
    const geometry = new THREE.SphereGeometry(0.25, 24, 24);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
    const star = new THREE.Mesh(geometry, material);

    const [x, y, z] = Array(3)
      .fill()
      .map(() => THREE.MathUtils.randFloatSpread(100));

    star.position.set(x, y, z);
    scene.add(star);
  }

  Array(200).fill().forEach(addStar);*/

  // Background

  // A picture's colours are sRGB; without saying so, three.js treats them as linear and they come out pale
  function colourTexture(path, onLoad) {
    const texture = new THREE.TextureLoader().load(path, onLoad);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  const spaceTexture = colourTexture('/assets/images/madoka/space.png', coverBackground);
  scene.background = spaceTexture;

  // Crops the background to fill the screen, the way CSS background-size: cover does, rather than stretching it
  function coverBackground() {
    if (!spaceTexture.image) return;

    const scale = camera.aspect / (spaceTexture.image.width / spaceTexture.image.height);
    const repeatX = Math.min(scale, 1);
    const repeatY = Math.min(1 / scale, 1);

    spaceTexture.repeat.set(repeatX, repeatY);
    spaceTexture.offset.set((1 - repeatX) / 2, (1 - repeatY) / 2);
  }

  // Avatar

  // A card is CARD_HEIGHT tall and as wide as its picture's own proportions, so the picture isn't stretched.
  // It's 2 wide until the picture loads; its width is its x scale.
  function card(path) {
    const material = new THREE.MeshBasicMaterial();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, CARD_HEIGHT, 0.1), material);
    mesh.scale.x = 2;
    material.map = colourTexture(path, (texture) => {
      mesh.scale.x = (CARD_HEIGHT * texture.image.width) / texture.image.height;
    });
    return mesh;
  }

  const poster = card('/assets/images/madoka/Puella Magi Madoka Magica.jpg');
  const mami = card('/assets/images/madoka/Mami_Tomoe.jpg');
  const sakura = card('/assets/images/madoka/Kyoko_Sakura.jpg');
  const sayaka = card('/assets/images/madoka/Sayaka_Miki.jpg');
  const homura = card('/assets/images/madoka/Homura_Akemi.jpg');
  const madoka = card('/assets/images/madoka/Madoka_Kaname.jpg');

  scene.add(poster);
  poster.position.z = -POSTER_DISTANCE;
  poster.position.x = POSTER_X;

  scene.add(mami);
  mami.position.z = 59;
  mami.position.x = -2.5;
  mami.rotateY(-1.8);

  scene.add(sakura);
  sakura.position.z = 90;
  sakura.position.x = -1;
  sakura.rotateY(-1.2);

  scene.add(sayaka);
  sayaka.position.z = 108.7;
  sayaka.position.x = -1.6;
  sayaka.rotateY(-4.4);

  scene.add(homura);
  homura.position.z = 139.8;
  homura.position.x = -0.5;
  homura.rotateY(-3.7);

  scene.add(madoka);
  madoka.position.z = 164.5;
  madoka.position.x = 0.5;

  // Moon

  const moonTexture = colourTexture('/assets/images/madoka/moon.jpg');
  // A normal map holds directions, not colours, so it stays linear
  const normalTexture = new THREE.TextureLoader().load('/assets/images/madoka/normal.jpg');

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(3, 32, 32),
    new THREE.MeshStandardMaterial({
      map: moonTexture,
      normalMap: normalTexture,
    })
  );

  scene.add(moon);

  moon.position.z = 30;
  moon.position.setX(-10);

  // Scroll Animation

  const textBlocks = document.querySelectorAll('main > header, main > section, main > blockquote');
  const pageTop = (el) => el.getBoundingClientRect().top + window.scrollY;

  // The scroll positions where each card arrives on this screen, as [scroll, camera travel] from the top of the page
  // to the bottom. Read from the layout every time, so fonts loading or the window resizing can't leave them stale.
  function cameraPath() {
    const scrollable = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    const path = [[0, 0]];
    for (const [index, share, travel] of CARD_STOPS) {
      const block = textBlocks[index];
      if (!block) continue;
      const top = pageTop(block);
      const next = textBlocks[index + 1] ? pageTop(textBlocks[index + 1]) : top + block.offsetHeight;
      const scroll = THREE.MathUtils.clamp(top + share * (next - top) - window.innerHeight / 2, 0, scrollable);
      // Never move backwards, even if a block was removed and the stops are out of order
      if (scroll > path[path.length - 1][0]) path.push([scroll, travel]);
    }
    path.push([Math.max(scrollable, path[path.length - 1][0] + 1), END_TRAVEL]);
    return path;
  }

  function cameraTravel(scroll) {
    const path = cameraPath();
    const next = path.findIndex(([at], i) => i > 0 && at >= scroll);
    if (next === -1) return END_TRAVEL;
    const [fromScroll, fromTravel] = path[next - 1];
    const [toScroll, toTravel] = path[next];
    return THREE.MathUtils.mapLinear(Math.max(scroll, 0), fromScroll, toScroll, fromTravel, toTravel);
  }

  function moveCamera() {
    const t = -cameraTravel(window.scrollY);
    moon.rotation.x += 0.05;
    moon.rotation.y += 0.075;
    moon.rotation.z += 0.05;

    //poster.rotation.y += 0.01;
    //poster.rotation.z += 0.01;

    camera.position.z = t * -0.01;
    camera.position.x = t * -0.0002;
    camera.rotation.y = t * -0.0002;
  }

  document.body.onscroll = moveCamera;

  // Cards on phones and portrait screens

  // There the text fills the width, so a card passing by in the world would be hidden behind it. Instead each card
  // rides in the empty gap right below its character's own quote: centred, sized to the gap, and turning as it
  // crosses the screen. It hangs off the camera, so it stays put on screen whatever the camera does.
  // Landscape screens wider than a phone keep the cards where they are in the world.
  const NARROW_QUERY = window.matchMedia('(max-width: 640px), (orientation: portrait)');
  // Words from each character's quote, in the order of the cards below; a card follows the quote that contains them
  const CARD_QUOTES = [
    "I just pretend to be cool",   // Mami
    "A magical girl's wish",       // Kyoko
    "I can block out the pain",    // Sayaka
    "I'll do it over",             // Homura
    "mistake to have hope",        // Madoka
  ];
  // How much of the gap's height a card fills, the limits on its height in pixels, and on its width
  const CARD_GAP_SHARE = 0.8;
  const CARD_MIN_PX = 160;
  const CARD_MAX_SHARE_OF_SCREEN = 0.5;
  const CARD_MAX_SHARE_OF_WIDTH = 0.85;
  // How far a card turns as it crosses the screen, in radians: around its upright axis, and tipping back
  const CARD_TURN = 0.9;
  const CARD_TIP = 0.15;

  const cards = [mami, sakura, sayaka, homura, madoka]; // in the order of CARD_STOPS and CARD_QUOTES
  const quoteBlocks = document.querySelectorAll('main > blockquote');
  const cardQuotes = CARD_QUOTES.map((words) => {
    const quote = [...quoteBlocks].find((q) => q.textContent.includes(words));
    if (!quote) console.warn(`The Price of Magic: no quote contains "${words}", so its card is hidden on narrow screens`);
    return quote;
  });
  const cardHomes = cards.map((card) => ({ position: card.position.clone(), quaternion: card.quaternion.clone() }));
  let narrowCards = false;
  scene.add(camera);

  function setNarrowCards(on) {
    if (on === narrowCards) return;
    narrowCards = on;
    cards.forEach((card, k) => {
      if (on) {
        camera.add(card);
      } else {
        scene.add(card);
        card.position.copy(cardHomes[k].position);
        card.quaternion.copy(cardHomes[k].quaternion);
        card.visible = true;
      }
      // Drawn over the moon and torus, which could otherwise pass in front of a card held close to the camera
      card.material.depthTest = !on;
      card.renderOrder = on ? 10 : 0;
    });
  }

  function placeNarrowCards() {
    if (!narrowCards) return;
    const screenHeight = canvas.clientHeight;
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

    cards.forEach((card, k) => {
      const above = cardQuotes[k];
      const below = above && above.nextElementSibling;
      if (!below) { card.visible = false; return; }

      const gapTop = above.getBoundingClientRect().bottom;
      const gapBottom = below.getBoundingClientRect().top;
      const centre = (gapTop + gapBottom) / 2;
      const proportions = card.scale.x / CARD_HEIGHT;
      const cardPx = Math.min(
        THREE.MathUtils.clamp((gapBottom - gapTop) * CARD_GAP_SHARE, CARD_MIN_PX, screenHeight * CARD_MAX_SHARE_OF_SCREEN),
        (canvas.clientWidth * CARD_MAX_SHARE_OF_WIDTH) / proportions,
      );

      card.visible = centre > -cardPx && centre < screenHeight + cardPx;
      if (!card.visible) return;

      // Far enough away to be cardPx tall, and level with the gap's centre on screen
      const distance = (CARD_HEIGHT * screenHeight) / (2 * halfHeight * cardPx);
      const screenY = 1 - (2 * centre) / screenHeight;
      card.position.set(0, screenY * distance * halfHeight, -distance);

      // 1 as the gap enters at the bottom, 0 as it leaves at the top; cards turn alternate ways
      const crossing = THREE.MathUtils.clamp(centre / screenHeight, 0, 1) - 0.5;
      const side = k % 2 ? 1 : -1;
      card.rotation.set(CARD_TIP * crossing, CARD_TURN * crossing * side, 0.05 * side);
    });
  }

  // Animation Loop

  function animate() {
    requestAnimationFrame(animate);

    torus.rotation.x += 0.01;
    torus.rotation.y += 0.005;
    torus.rotation.z += 0.01;

    moon.rotation.x += 0.005;

    // controls.update();

    placeNarrowCards();
    renderer.render(scene, camera);
  }

  // Windows Resize

  function onWindowResize() {

    const aspect = canvas.clientWidth / canvas.clientHeight;
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const fittedHalfHeight = Math.max(halfHeight, MIN_HALF_WIDTH / aspect);

    camera.aspect = aspect;
    camera.fov = THREE.MathUtils.radToDeg(Math.atan(fittedHalfHeight)) * 2;
    camera.updateProjectionMatrix();

    // Slide the poster in from the right until it fits on narrower screens
    const halfWidth = fittedHalfHeight * aspect;
    poster.position.x = Math.min(POSTER_X, POSTER_DISTANCE * halfWidth * 0.9 - 1);
    // On a portrait screen the title spans the width, so the poster goes below it
    poster.position.y = aspect < 1 ? POSTER_PORTRAIT_Y : 0;

    setNarrowCards(NARROW_QUERY.matches);
    coverBackground();
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    moveCamera();

  }

  window.addEventListener('resize', onWindowResize);
  onWindowResize();

  animate();

} else {

  const warning = WebGL.getWebGL2ErrorMessage();
  document.getElementById('bg').appendChild(warning);

}