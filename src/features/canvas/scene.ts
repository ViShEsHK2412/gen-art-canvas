// The main thread's scene index (2.5): each drawn object's world box, in artboard units, for hit
// testing (2.6), the marquee (2.8) and the on-screen query. Two writers, each for its own kind: the
// viewport indexes the sketch layers it places (2.8), the evaluator hook the Shapes it answers for.
import { SceneIndex } from '@/features/geometry/scene-index';

export const sceneIndex = new SceneIndex();
