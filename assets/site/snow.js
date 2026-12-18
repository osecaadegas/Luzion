const canvas = document.getElementById('winter-snow');
const ctx = canvas?.getContext('2d');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const photo = document.querySelector('.winter-photo');
let flakes = [], frame, last = 0, width, height, bounds;

function measure() {
  bounds = photo?.getBoundingClientRect();
}
function resize() {
  width = canvas.width = window.innerWidth;
  height = canvas.height = window.innerHeight;
  measure();
  const count = Math.min(115, Math.ceil(width * height / 15500));
  flakes = Array.from({length:count + (photo ? 45 : 0)}, (_,i)=>({
    local:i>=count, x:Math.random(), y:Math.random(), phase:Math.random()*6.28,
    velocity:16+Math.random()*35, alpha:.3+Math.random()*.5,
    size:.65+Math.random()*1.45, star:i<count && i%10===0
  }));
}
function draw(time) {
  frame = requestAnimationFrame(draw);
  if(time-last<32) return;
  const dt = Math.min(time-last,80)/1000;
  last = time;
  ctx.clearRect(0,0,width,height);
  ctx.fillStyle = '#fff';
  ctx.font = '14px sans-serif';
  for(const f of flakes) {
    const box = f.local ? bounds : null;
    if(box && (box.bottom<0 || box.top>height || !box.height)) continue;
    const w=box?.width || width, h=box?.height || height;
    f.y=(f.y+dt*f.velocity/h)%1;
    const x=(box?.left || 0)+f.x*w+Math.sin(time*.00085+f.phase)*12;
    const y=(box?.top || 0)+f.y*h;
    if(box && (x<box.left+6 || x>box.right-6)) continue;
    ctx.globalAlpha=f.alpha;
    if(f.star) ctx.fillText('❄',x,y);
    else {
      ctx.beginPath();
      ctx.arc(x,y,f.local?f.size*.6:f.size,0,Math.PI*2);
      ctx.fill();
    }
  }
}
function sync() {
  cancelAnimationFrame(frame);
  if(document.hidden || reduce.matches) {
    ctx.clearRect(0,0,width,height);
    return;
  }
  resize();
  frame=requestAnimationFrame(draw);
}
if(ctx) {
  window.addEventListener('resize',resize);
  if(photo) {
    window.addEventListener('scroll',measure,{passive:true});
    new ResizeObserver(measure).observe(document.body);
  }
  document.addEventListener('visibilitychange',sync);
  reduce.addEventListener('change',sync);
  sync();
}
