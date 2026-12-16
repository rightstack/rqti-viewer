import { cn } from "../lib/utils";
import { MATRIX_PICKER_MAX } from "./highSchoolSymbols";

export interface MatrixHover {
  rows: number;
  cols: number;
}

interface MatrixSizePopoverProps {
  top: number;
  left: number;
  hover: MatrixHover | null;
  onHover: (cell: MatrixHover | null) => void;
  onSelect: (rows: number, cols: number) => void;
}

const SIZES = Array.from({ length: MATRIX_PICKER_MAX }, (_, index) => index + 1);

export function MatrixSizePopover({ top, left, hover, onHover, onSelect }: MatrixSizePopoverProps) {
  return (
    <div
      className="qti-ext-mlk-matrix-popover"
      role="dialog"
      aria-label="행렬 크기 선택"
      style={{ top, left }}
      onPointerDown={(event) => event.preventDefault()}
      onPointerLeave={() => onHover(null)}
    >
      <p className="qti-ext-mlk-matrix-caption">
        {hover ? `${hover.rows} × ${hover.cols} 행렬 삽입` : "행렬 크기 선택"}
      </p>
      <div
        className="qti-ext-mlk-matrix-grid"
        style={{ gridTemplateColumns: `repeat(${MATRIX_PICKER_MAX}, 1.15rem)` }}
      >
        {SIZES.flatMap((row) =>
          SIZES.map((col) => {
            const active = hover !== null && row <= hover.rows && col <= hover.cols;
            return (
              <button
                key={`${row}x${col}`}
                type="button"
                className={cn(
                  "qti-ext-mlk-matrix-cell",
                  active && "qti-ext-mlk-matrix-cell--active"
                )}
                aria-label={`${row} × ${col} 행렬`}
                onPointerDown={(event) => event.preventDefault()}
                onPointerEnter={() => onHover({ rows: row, cols: col })}
                onClick={() => onSelect(row, col)}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
