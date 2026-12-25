// Scripted practice traffic. These routes and damage values are gameplay settings.
//   span     metres across, for a camera that has to frame it
//   view     metres of room its burst needs: the hit camera stops no nearer to it or to the way it will go
//   death    how it goes: `roll`, `yaw` and `drop` (the nose going down) in rad/s, each between two figures and drawn afresh for
//            every kill; `settle`, the seconds it takes to reach them; `burst`, the size of the explosion; `fires`, where on
//            the airframe it burns; `flame`, how large; `again`, how strong a second burst is on the way down, if there is one
export const TRAFFIC = [
  {asset:'mig15',name:'MIG-15',centre:[-700,1050,-4400],radius:2100,rate:.095,phase:0,hp:6,heat:1,bank:-.32,span:10.4,view:28,
    death:{roll:[1.5,4.2],yaw:[-.3,.3],drop:[-.1,.35],settle:.6,burst:1,flame:.58,fires:[[0,.4,3.6],[1.6,.1,.6]]}},
  {asset:'tu95',name:'TU-95 BEAR',centre:[-1100,1650,-6900],radius:3300,rate:.061,phase:2.1,hp:12,heat:2.5,bank:-.22,span:50,view:64,
    death:{roll:[.24,.42],yaw:[.02,.08],drop:[.14,.24],settle:1.5,burst:1.6,again:1,flame:1.8,fires:[[7,.2,-3],[14,.2,0],[-1,1,6]]}},
  {asset:'hind',name:'MI-24 HIND',centre:[2300,150,-5100],radius:900,rate:.052,phase:4.1,hp:8,heat:.65,bank:-.15,span:17,view:32,
    death:{roll:[.1,.45],yaw:[2.2,3.8],drop:[.12,.35],settle:1.1,burst:1,flame:.68,fires:[[0,1.9,.6],[.4,1.2,5]]}},
];
export function trafficPose(target,time) {
  const s=target.route,p=time*s.rate+s.phase;
  target.position.set(s.centre[0]+Math.sin(p)*s.radius,s.centre[1]+Math.sin(p*.7)*35,s.centre[2]+Math.cos(p)*s.radius);
  target.velocity.set(Math.cos(p)*s.radius*s.rate,Math.cos(p*.7)*24.5*s.rate,-Math.sin(p)*s.radius*s.rate);
}
