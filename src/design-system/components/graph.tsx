import '@xyflow/react/dist/base.css';
import { Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node, type ReactFlowProps } from '@xyflow/react';

/**
 * The node graph canvas: xyflow (React Flow) with the design system's look and defaults. Nodes draw
 * themselves with `.node` and `.port` (DESIGN.md §6.24); wires use the graph wire tokens; ports are
 * GraphPort, a hit area over the port's shape. Pan with drag or the wheel, zoom with Ctrl+wheel.
 */
export function GraphCanvas<N extends Node = Node, E extends Edge = Edge>(props: ReactFlowProps<N, E>) {
  return (
    <ReactFlow<N, E>
      minZoom={0.2}
      maxZoom={2}
      zoomOnDoubleClick={false}
      deleteKeyCode={['Delete', 'Backspace']}
      fitViewOptions={{ padding: '32px', maxZoom: 1 }}
      // Personal, non-commercial use: React Flow allows hiding its attribution.
      proOptions={{ hideAttribution: true }}
      {...props}
    />
  );
}

/** Where a wire attaches: an input on the node's left edge, an output on its right. */
export function GraphPort({ dir, id, disabled }: { dir: 'in' | 'out'; id: string; disabled?: boolean }) {
  return <Handle type={dir === 'in' ? 'target' : 'source'} position={dir === 'in' ? Position.Left : Position.Right} id={id} isConnectable={!disabled} className="port__handle" />;
}

export { ReactFlowProvider as GraphProvider, useReactFlow as useGraphView };
export type { Connection as GraphConnection, Edge as GraphWire, EdgeChangeset as GraphWireChanges, Node as GraphNodeView, NodeChangeset as GraphNodeChanges, NodeProps as GraphNodeProps, OnDelete as GraphOnDelete } from '@xyflow/react';
