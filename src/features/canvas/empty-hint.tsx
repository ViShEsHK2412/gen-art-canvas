// The empty artboard's hint (2.19): one line and a way to an example. The canvas stays usable under it
// (drawing the first shape is the main way out), so only the button takes the pointer. It centres in
// the space right of the tool strip, which sits over the canvas's start edge.
import { Button } from '@/design-system/components/button';

export function EmptyHint({ onExample }: { onExample?: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center py-6 ps-14 pe-6">
      <div className="flex max-w-80 flex-col items-center gap-3 text-center">
        <p className="text-ui text-pretty text-fg-tertiary">Draw a shape with the tools on the left, or start from an example</p>
        {onExample && (
          <span className="pointer-events-auto">
            <Button onClick={onExample}>Start from an example</Button>
          </span>
        )}
      </div>
    </div>
  );
}
