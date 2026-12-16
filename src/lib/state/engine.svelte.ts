import type { GrainRenderer } from '#lib/grain/renderer.ts';

class Engine {
	renderer = $state.raw<GrainRenderer | null>(null);
	passMs = $state(0);
	rendering = $state(false);
}

export const engine = new Engine();
