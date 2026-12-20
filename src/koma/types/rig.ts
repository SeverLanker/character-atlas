export type PartRole =
  | 'back_hair'
  | 'skirt_back'
  | 'twin_tail_l'
  | 'twin_tail_r'
  | 'body'
  | 'skirt_front'
  | 'head_base'
  | 'eye_l'
  | 'eye_r'
  | 'eye_l_pupil'
  | 'eye_r_pupil'
  | 'eye_closed'
  | 'eyebrows'
  | 'mouth'
  | 'mouth_open'
  | 'front_hair'
  | 'accessory'
  | 'custom';

export interface RigParams {
  // Head / Face Angle (Live2D ParamAngleX/Y/Z)
  angleX: number; // -30 .. 30, calibrated inspection -45 .. 45
  angleY: number; // -30 .. 30
  angleZ: number; // -30 .. 30

  // Eyes & Face Expressions
  eyeLOpen: number; // 0 .. 1
  eyeROpen: number; // 0 .. 1
  eyeBallX: number; // -1 .. 1
  eyeBallY: number; // -1 .. 1
  browY: number; // -1 .. 1 (-1 angry/tsun, 0 normal, +1 surprised)
  mouthOpenY: number; // 0 .. 1
  cheekBlush: number; // 0 .. 1

  // Body & Physics Controls
  bodyAngleX: number; // -10 .. 10
  bodyAngleZ: number; // -10 .. 10
  breath: number; // 0 .. 1
  physicsStrength: number; // 0 .. 2
  bustPhysics: number; // 0 .. 1
  hairPhysics: number; // 0 .. 1
  wind: number; // 0 .. 2
}

export interface Point2D {
  x: number;
  y: number;
}

export interface RectNorm {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AvatarLandmarks {
  headPivot: Point2D; // Neck / head rotation center
  headCenter: Point2D; // Center of face
  faceRadius: { rx: number; ry: number };
  leftEye: RectNorm; // Viewer's left eye (character's right)
  rightEye: RectNorm; // Viewer's right eye (character's left)
  mouth: RectNorm;
  leftBrow: { x: number; y: number; w: number };
  rightBrow: { x: number; y: number; w: number };
  leftCheek: Point2D;
  rightCheek: Point2D;
  bustCenter: RectNorm;
  hairRootL: Point2D;
  hairRootR: Point2D;
  bangsRoot: Point2D;
}

export interface RigPart {
  id: string;
  name: string;
  role: PartRole;
  imageUrl: string;
  zIndex: number;
  visible: boolean;
  opacity: number;
  depth: number; // -1 (far back) .. +1 (foreground) for 2.5D head parallax
  pivot: Point2D; // Normalized 0..1 anchor point
  bounds: RectNorm; // Non-empty region in normalized 0..1 coords
  meshCols: number;
  meshRows: number;
  physicsWeight: number; // 0..1 sway factor
  followHead: number; // 0 = body space, 1 = full head space
  source: 'nano-banana-3' | 'local-smart' | 'preset';
  promptHint?: string;
  alignmentWarning?: string;
}

// One scanline is [y, x1, left1, right1, x2, left2, right2, ...] in artwork pixels.
export interface TurnKeyforms {
  head: number[][];
  neck?: number[][];
  rear?: number[][];
  reveals?: { id: string; side: -1 | 1; start: number; end: number }[];
}

export interface PortraitCalibration {
  leftMask: string;
  rightMask: string;
  travel: number;
  chin: number;
  lip: number;
  shortening: number;
  fringe: number;
  gaze: number;
  ornamentSide: -1 | 0 | 1;
  keyforms?: TurnKeyforms;
}

export interface AvatarModel {
  id: string;
  name: string;
  sourceImageUrl: string;
  width: number;
  height: number;
  parts: RigPart[];
  landmarks: AvatarLandmarks;
  createdWith: 'nano-banana-3' | 'local-smart' | 'preset';
  createdAt: number;
  modelNote?: string;
  /** Fraction of eye landmark height at full downward gaze. Undefined preserves legacy motion. */
  upperLidFollow?: number;
  /** Downward iris travel as a fraction of eye height, independent of the lids. */
  irisDownTravel?: number;
  hairPerspective?: boolean;
  turnProfile?: "asae-45-v1" | "asae-45-v2" | "portrait-v1";
  portraitCalibration?: PortraitCalibration;
}

export interface PhysicsState {
  hairL: { angle: number; vel: number };
  hairR: { angle: number; vel: number };
  bangs: { angle: number; vel: number };
  backHair: { angle: number; vel: number };
  skirtFront: { angle: number; vel: number };
  skirtBack: { angle: number; vel: number };
  accessory: { angle: number; vel: number };
  bust: { offsetY: number; velY: number; offsetX: number; velX: number };
  bounce: { offsetY: number; velY: number };
  lidDown?: number;
  prevAngleX: number;
  prevAngleY: number;
  prevAngleZ: number;
  prevBodyX: number;
  windPhase: number;
}
