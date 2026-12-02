import type { ExternalRef, GpuRef } from 'wland/engine';

export interface AppDisplay {
  accelerated: boolean;
  scale: number;
  sharedBuffers: boolean;
  gpu: boolean;
  vulkan: boolean;
}

interface DisplayOperations {
  open: { args: { id: number; size: number }; result: number };
  read: { args: { token: number; spans: { offset: number; length: number }[] }; result: ArrayBuffer };
  close: { args: { token: number }; result: void };
  gpu: { args: { ref: GpuRef }; result: ImageBitmap | null };
  vulkan: { args: { ref: ExternalRef }; result: ImageBitmap | null };
}

export type DisplayOperation = {
  [Kind in keyof DisplayOperations]: { type: Kind } & DisplayOperations[Kind]['args'];
}[keyof DisplayOperations];
export type DisplayResult<Operation extends DisplayOperation = DisplayOperation> = DisplayOperations[Operation['type']]['result'];

export interface DisplayRequest {
  id: number;
  operation: DisplayOperation;
}

export type DisplayReply = { id: number; result: DisplayResult } | { id: number; error: string };
