const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
let audio;addEventListener('click',()=>{audio??=new AudioContext();if(window.Notification?.permission==='default')Notification.requestPermission()});
function alertUser(text){
 if(audio){const o=audio.createOscillator();o.frequency.value=880;o.connect(audio.destination);o.start();o.stop(audio.currentTime+.5)}
 navigator.vibrate?.(300);document.title='🔔 '+text;
 try{if(Notification.permission==='granted')new Notification(text)}catch{}
}
function live(fn){const e=new EventSource('/events');e.onmessage=fn;e.onopen=fn}
