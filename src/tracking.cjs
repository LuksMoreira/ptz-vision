const modes = ['Off', 'Single_Track', 'Frame_Track'];
function parseTracking(text) {
  const mode = /^\s*get_aimode\s*=\s*(Off|Single_Track|Frame_Track)\s*$/m.exec(text)?.[1];
  if (!mode) throw new Error('Tracking compatível não confirmado pela câmera.');
  return mode;
}
module.exports = { modes, parseTracking };
