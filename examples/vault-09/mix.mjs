// Scene positions in seconds, one gain per track in dB. Only the bolt and hinge move together.
export const vault = {
  id: 'vault-09',
  title: 'Vault 09',
  question: 'Which way did the guard go when the lock snapped?',
  kind: 'game',
  duration: 12, focus: 6.2, crossing: 4.55, opening: 6.42,
  moving: 2, effect: 3, follow: [4], selected: 1,
  tracks: [
    {name:'Air duct', file:'room.wav', start:0, bed:true},
    {name:'Dial', file:'dial.wav', start:1.35, pan:-.17},
    {name:'Boots', file:'steps.wav', start:.6381},
    {name:'Bolt', file:'bolt.wav', start:5.7002, pan:.13},
    {name:'Hinge', file:'door.wav', start:6.42, pan:.33},
  ],
  gains: [
    [10,6,3,-6,-9],
    [10,8,8,-6,-8],
    [7,7,8,-7,-9],
    [9,8,8,-6,-10],
  ],
  checklist:['The direction of travel is clear','The bolt feels heavy','The last step stays audible'],
};
