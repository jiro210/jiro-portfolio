// @ts-nocheck
// Pose tạm dựng bằng code, thay dần bằng clip thật.
// Mỗi dòng: [xương, xương con, hướng trong hệ của MC: +z trước, +x bên trái MC]. 'P' = hướng về tay người chơi.
export const POSE = {
  lean: [['Neck','Head',[0,1,.35]],['Head','HeadTop_End',[0,1,.55]],['RightArm','RightForeArm',[-.25,-.9,.3]],['RightForeArm','RightHand',[.93,.08,.36]],['LeftArm','LeftForeArm',[.25,-.9,.36]],['LeftForeArm','LeftHand',[-.9,.22,.38]]],
  hold: [['RightArm','RightForeArm',[-.25,-.8,.45]],['RightForeArm','RightHand',[-.05,.15,1]]],
  pick: [['Spine','Spine1',[0,.55,.83]],['Spine2','Neck',[0,.3,.95]],['Neck','Head',[0,.8,.6]],['RightUpLeg','RightLeg',[-.12,-.5,.86]],['LeftUpLeg','LeftLeg',[.12,-.5,.86]],['RightLeg','RightFoot',[0,-.72,-.7]],['LeftLeg','LeftFoot',[0,-.72,-.7]],['RightFoot','RightToeBase',[0,-.4,.9]],['LeftFoot','LeftToeBase',[0,-.4,.9]],['RightArm','RightForeArm',[-.08,-.85,.5]],['RightForeArm','RightHand',[0,-.95,.3]]],
  reach: [['RightArm','RightForeArm',[-.15,-.55,.82]],['RightForeArm','RightHand',[0,-.25,.97]]],
  pull: [['RightArm','RightForeArm',[-.3,-.75,-.6]],['RightForeArm','RightHand',[-.1,-.55,-.83]]],
  beckon: [['LeftArm','LeftForeArm',[.55,-.45,.7]],['LeftForeArm','LeftHand',[.05,1,.25]]],
  door: [['RightArm','RightForeArm',[-.15,-.25,.96]],['RightForeArm','RightHand',[.05,.1,1]],['LeftArm','LeftForeArm',[.15,-.25,.96]],['LeftForeArm','LeftHand',[-.05,.1,1]]],
  chin: [['LeftArm','LeftForeArm',[.2,-.8,.55]],['LeftForeArm','LeftHand',[-.5,.82,.3]]],
  shrug: [['LeftArm','LeftForeArm',[.65,-.6,.3]],['LeftForeArm','LeftHand',[.55,.2,.8]]],
  point: [['LeftArm','LeftForeArm',[.45,-.3,.85]],['LeftForeArm','LeftHand',[.2,0,1]]],
  nape: [['LeftArm','LeftForeArm',[.85,.25,.2]],['LeftForeArm','LeftHand',[-.75,.55,-.35]]],
  pullL: [['LeftArm','LeftForeArm','P'],['LeftForeArm','LeftHand','P']],
  flinch: [['Spine','Spine1',[0,.93,-.37]],['RightArm','RightForeArm',[-.5,-.5,.7]],['RightForeArm','RightHand',[.2,.9,.4]],['LeftArm','LeftForeArm',[.5,-.5,.7]],['LeftForeArm','LeftHand',[-.2,.9,.4]]],
  cross: [['RightArm','RightForeArm',[-.25,-.9,.3]],['RightForeArm','RightHand',[.93,.08,.36]],['LeftArm','LeftForeArm',[.25,-.9,.36]],['LeftForeArm','LeftHand',[-.9,.22,.38]]],
  stretch: [['Spine','Spine1',[0,.98,-.2]],['RightArm','RightForeArm',[-.3,.95,.1]],['RightForeArm','RightHand',[.1,1,0]],['LeftArm','LeftForeArm',[.3,.95,.1]],['LeftForeArm','LeftHand',[-.1,1,0]]],
  yawn: [['Neck','Head',[0,1,-.2]],['Head','HeadTop_End',[0,1,-.35]],['RightArm','RightForeArm',[-.3,-.55,.78]],['RightForeArm','RightHand',[.55,.8,-.1]]],
  akimbo: [['RightArm','RightForeArm',[-.75,-.65,-.12]],['RightForeArm','RightHand',[.7,-.68,.22]],['LeftArm','LeftForeArm',[.75,-.65,-.12]],['LeftForeArm','LeftHand',[-.7,-.68,.22]]],
  shield: [['LeftArm','LeftForeArm',[.4,.1,.9]],['LeftForeArm','LeftHand',[-.65,.74,.1]],['Neck','Head',[0,.95,-.3]]],
  lookdown: [['Spine','Spine1',[0,.96,.28]],['Neck','Head',[0,.8,.6]],['Head','HeadTop_End',[0,.6,.8]]],
  sit: [['RightUpLeg','RightLeg',[-.1,-.12,1]],['LeftUpLeg','LeftLeg',[.1,-.12,1]],['RightLeg','RightFoot',[0,-1,.05]],['LeftLeg','LeftFoot',[0,-1,.05]],['LeftArm','LeftForeArm',[.22,-.95,.15]],['LeftForeArm','LeftHand',[-.2,-.5,.85]]],
};
