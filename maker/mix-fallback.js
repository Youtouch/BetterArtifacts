// Some embedded browsers offer media playback but no Web Audio graph.
const source = '<!DOCTYPE html>' + document.documentElement.outerHTML;
const project = JSON.parse(document.getElementById('project').textContent);
const main = document.querySelector('main');
main.replaceChildren();
const title = document.createElement('h1');
title.textContent = project.title;
const hint = document.createElement('p');
hint.textContent = 'Mixing needs Web Audio. Listen to the original tracks below, or download this session and open it in a browser with Web Audio enabled.';
const link = document.createElement('a');
link.textContent = 'Download editable session';
link.href = URL.createObjectURL(new Blob([source], {type:'text/html'}));
link.download = 'audio-session.html';
link.style.color = '#7ee5c2';
main.style.paddingTop = '32px';
main.id = 'source-tracks';
main.append(title, hint, link);
for (const track of project.tracks) {
  const label = document.createElement('h2');
  label.textContent = track.name;
  const player = document.createElement('audio');
  player.controls = true;
  player.preload = 'none';
  player.src = 'data:' + (track.mime || 'audio/wav') + ';base64,' + track.audio;
  main.append(label, player);
}
