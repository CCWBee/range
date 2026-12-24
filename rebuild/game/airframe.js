// The picture's aircraft with the members the simulation and the HUD use: what hangs on it, and where it lets go of it.
import * as THREE from '../../vendor/three.module.js';

export class Airframe {
  constructor(jet) { this.jet = jet; this.root = jet.root; this.type = 'typhoon'; this.skinName = 'grey'; }
  // Its parts are moved as the picture is drawn; only its place is wanted sooner.
  update(dt, flight) { this.root.position.copy(flight.position); this.root.quaternion.copy(flight.attitude); }
  prepare() {}
  setType(type) { return type === this.type; }
  setSkin(name) { return name === this.skinName; }

  // Hides a store and returns where in the world it hung.
  drop(store, spare) {
    this.root.updateMatrixWorld(true); if (!store) return this.root.localToWorld(new THREE.Vector3(...spare));
    store.visible = false; return store.getWorldPosition(new THREE.Vector3());
  }
  releaseStore(index) { return this.drop(this.jet.stores[index], [0, -.7, .3]); }
  releaseMissile(index) { return this.drop(this.jet.rails[index], [0, -1, 0]); }
  releaseRocket() { return this.drop(null, [0, -.7, .3]); }
  resetStores() { for (const s of this.jet.stores) s.visible = true; }
  resetMissiles() { for (const s of this.jet.rails) s.visible = true; }
  resetRockets() {}
}
