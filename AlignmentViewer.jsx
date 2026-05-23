import React, { useEffect, useRef, useMemo, useCallback, useState } from 'react';
import * as d3 from 'd3';

const BASE_COLORS = {
  A: '#1f77b4',
  T: '#d62728',
  G: '#2ca02c',
  C: '#ff7f0e',
  N: '#7f7f7f',
  '-': '#bdbdbd',
};

const MATCH_COLOR = '#2ca02c';
const MISMATCH_COLOR = '#d62728';
const GAP_COLOR = '#9e9e9e';

const ZOOM_LABEL_THRESHOLD = 0.55;
const ZOOM_READNAME_THRESHOLD = 0.25;
const ZOOM_MIN = 0.15;
const ZOOM_MAX = 6;

function isMismatch(refBase, readBase) {
  if (!refBase || !readBase) return false;
  if (readBase === '-' || refBase === '-') return true;
  return refBase.toUpperCase() !== readBase.toUpperCase();
}

function baseColor(base) {
  if (!base) return '#cccccc';
  return BASE_COLORS[base.toUpperCase()] || '#cccccc';
}

function phredScore(qualChar) {
  if (!qualChar) return null;
  return qualChar.charCodeAt(0) - 33;
}

function errorProbability(q) {
  if (q == null) return null;
  return Math.pow(10, -q / 10);
}

export default function AlignmentViewer({
  reference,
  reads,
  width = 900,
  charWidth = 14,
  rowHeight = 22,
  padding = { top: 40, right: 30, bottom: 30, left: 80 },
  showBaseColors = true,
  highlightMismatches = true,
  title = 'Reference vs Reads Alignment',
}) {
  const svgRef = useRef(null);
  const zoomRef = useRef(null);
  const [variant, setVariant] = useState(null);

  const refSeq = useMemo(
    () => (reference || '').toUpperCase().split(''),
    [reference]
  );

  const layout = useMemo(() => {
    const seqLen = refSeq.length;
    const readCount = reads ? reads.length : 0;
    const viewWidth = Math.max(width, padding.left + padding.right + seqLen * charWidth);
    const viewHeight =
      padding.top +
      padding.bottom +
      rowHeight +
      10 +
      readCount * rowHeight +
      (title ? 20 : 0);
    return { seqLen, readCount, viewWidth, viewHeight };
  }, [refSeq, reads, width, charWidth, rowHeight, padding, title]);

  const updateLabelVisibility = useCallback((transform) => {
    const k = transform.k;
    const svg = d3.select(svgRef.current);
    if (!svgRef.current) return;

    svg.selectAll('.base-label').style('display', null);
    svg.selectAll('.base-label').each(function () {
      const el = d3.select(this);
      const scaledCharWidth = charWidth * k;
      if (scaledCharWidth < 4 || k < ZOOM_LABEL_THRESHOLD) {
        el.style('display', 'none');
      }
    });

    if (k < ZOOM_READNAME_THRESHOLD) {
      svg.selectAll('.read-name-label, .ref-label').style('display', 'none');
    } else {
      svg.selectAll('.read-name-label, .ref-label').style('display', null);
    }

    if (k < 0.35) {
      svg.selectAll('.tick text').style('display', 'none');
    } else {
      svg.selectAll('.tick text').style('display', null);
    }
  }, [charWidth]);

  useEffect(() => {
    if (!svgRef.current || !refSeq.length) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const { seqLen, viewWidth, viewHeight } = layout;

    const totalWidth = Math.max(viewWidth, width);
    const innerWidth = totalWidth - padding.left - padding.right;
    const innerHeight = viewHeight;

    const defs = svg.append('defs');
    const clipId = 'clip-' + Math.random().toString(36).slice(2, 9);
    defs.append('clipPath')
      .attr('id', clipId)
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', innerWidth)
      .attr('height', innerHeight);

    svg.attr('width', totalWidth).attr('height', viewHeight);

    const gRoot = svg.append('g');

    if (title) {
      gRoot
        .append('text')
        .attr('x', totalWidth / 2)
        .attr('y', 18)
        .attr('text-anchor', 'middle')
        .attr('font-size', 16)
        .attr('font-weight', 'bold')
        .attr('fill', '#222')
        .text(title);
    }

    const topOffset = title ? padding.top + 20 : padding.top;

    const gFixed = gRoot.append('g').attr('class', 'fixed-layer');

    gFixed
      .append('text')
      .attr('class', 'ref-label')
      .attr('x', padding.left - 10)
      .attr('y', topOffset + rowHeight / 2 + 4)
      .attr('text-anchor', 'end')
      .attr('font-size', 12)
      .attr('fill', '#444')
      .text('Reference');

    (reads || []).forEach((read, rIdx) => {
      const name = read.name || `read_${rIdx + 1}`;
      const readsTop = topOffset + rowHeight + 10;
      gFixed
        .append('text')
        .attr('class', 'read-name-label')
        .attr('x', padding.left - 10)
        .attr('y', readsTop + rIdx * rowHeight + rowHeight / 2 + 4)
        .attr('text-anchor', 'end')
        .attr('font-size', 11)
        .attr('fill', '#555')
        .text(name);
    });

    const gZoomable = gRoot
      .append('g')
      .attr('class', 'zoomable-layer')
      .attr('transform', `translate(${padding.left}, ${topOffset})`)
      .attr('clip-path', `url(#${clipId})`);

    const gClip = gZoomable
      .append('g')
      .attr('class', 'clip-inner')
      .attr('transform', `translate(0, 0)`);

    const refRow = gClip.append('g').attr('class', 'ref-row');

    refRow
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', seqLen * charWidth)
      .attr('height', rowHeight)
      .attr('fill', '#f5f5f5')
      .attr('stroke', '#d0d0d0');

    const refBases = refRow.selectAll('.ref-base').data(refSeq);
    refBases
      .enter()
      .append('rect')
      .attr('class', 'ref-base')
      .attr('x', (_, i) => i * charWidth)
      .attr('y', 0)
      .attr('width', charWidth)
      .attr('height', rowHeight)
      .attr('fill', (d) => (showBaseColors ? baseColor(d) : '#f5f5f5'))
      .attr('fill-opacity', 0.18);

    refBases
      .enter()
      .append('text')
      .attr('class', 'base-label')
      .attr('data-x', (_, i) => i * charWidth + charWidth / 2)
      .attr('x', (_, i) => i * charWidth + charWidth / 2)
      .attr('y', rowHeight / 2 + 4)
      .attr('text-anchor', 'middle')
      .attr('font-family', 'monospace')
      .attr('font-size', 12)
      .attr('font-weight', 'bold')
      .attr('fill', '#222')
      .text((d) => d);

    const readsTop = rowHeight + 10;
    const readRows = gClip.append('g').attr('class', 'reads').attr('transform', `translate(0, ${readsTop})`);

    (reads || []).forEach((read, rIdx) => {
      const start = read.start || 0;
      const seq = (read.sequence || '').toUpperCase();
      const quals = read.qualities || '';

      const rowG = readRows
        .append('g')
        .attr('class', `read-row-${rIdx}`)
        .attr('transform', `translate(0, ${rIdx * rowHeight})`);

      rowG
        .append('rect')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', seqLen * charWidth)
        .attr('height', rowHeight)
        .attr('fill', rIdx % 2 === 0 ? '#ffffff' : '#fafafa');

      for (let i = 0; i < seq.length; i++) {
        const refPos = start + i;
        if (refPos < 0 || refPos >= seqLen) continue;

        const base = seq[i];
        const refBase = refSeq[refPos];
        const mismatch = isMismatch(refBase, base);
        const qualChar = quals[i] || null;

        const x = refPos * charWidth;

        let fill = '#ffffff';
        if (base === '-') {
          fill = GAP_COLOR;
        } else if (highlightMismatches) {
          fill = mismatch ? MISMATCH_COLOR : MATCH_COLOR;
        } else if (showBaseColors) {
          fill = baseColor(base);
        }

        const cellRect = rowG
          .append('rect')
          .attr('x', x)
          .attr('y', 2)
          .attr('width', charWidth)
          .attr('height', rowHeight - 4)
          .attr('fill', fill)
          .attr('fill-opacity', 0.35)
          .attr('rx', 2);

        if (mismatch) {
          cellRect
            .attr('class', 'variant-cell')
            .style('cursor', 'pointer')
            .on('mouseenter', function () {
              d3.select(this)
                .attr('stroke', MISMATCH_COLOR)
                .attr('stroke-width', 2)
                .attr('fill-opacity', 0.6);
            })
            .on('mouseleave', function () {
              d3.select(this)
                .attr('stroke', 'none')
                .attr('fill-opacity', 0.35);
            })
            .on('click', function (event) {
              event.stopPropagation();
              const q = phredScore(qualChar);
              const p = errorProbability(q);
              setVariant({
                refPos,
                refBase,
                readBase: base,
                readName: read.name || `read_${rIdx + 1}`,
                qualChar,
                qualScore: q,
                errorProb: p,
                clientX: event.clientX,
                clientY: event.clientY,
              });
            });
        }

        rowG
          .append('text')
          .attr('class', 'base-label')
          .attr('data-x', x + charWidth / 2)
          .attr('x', x + charWidth / 2)
          .attr('y', rowHeight / 2 + 4)
          .attr('text-anchor', 'middle')
          .attr('font-family', 'monospace')
          .attr('font-size', 12)
          .attr(
            'fill',
            highlightMismatches
              ? mismatch
                ? MISMATCH_COLOR
                : MATCH_COLOR
              : showBaseColors
              ? baseColor(base)
              : '#222'
          )
          .attr('font-weight', mismatch ? 'bold' : 'normal')
          .text(base);
      }
    });

    svg.on('click', function () {
      setVariant(null);
    });

    const axisTop = readsTop + (reads || []).length * rowHeight + 6;
    const xScale = d3.scaleLinear().domain([0, seqLen]).range([0, seqLen * charWidth]);

    const gAxis = gClip.append('g').attr('class', 'x-axis').attr('transform', `translate(0, ${axisTop})`);

    const xAxis = d3
      .axisTop(xScale)
      .ticks(Math.min(10, Math.floor(seqLen / 10)))
      .tickFormat((d) => d);

    gAxis.call(xAxis).selectAll('text').attr('font-size', 10);

    const legend = gClip
      .append('g')
      .attr('class', 'legend')
      .attr('transform', `translate(0, ${axisTop + 22})`);

    const items = [
      { label: 'Match', color: MATCH_COLOR },
      { label: 'Mismatch', color: MISMATCH_COLOR },
      { label: 'Gap', color: GAP_COLOR },
    ];

    items.forEach((it, i) => {
      const g = legend.append('g').attr('transform', `translate(${i * 130}, 0)`);
      g.append('rect')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', 14)
        .attr('height', 14)
        .attr('fill', it.color)
        .attr('fill-opacity', 0.35)
        .attr('stroke', it.color)
        .attr('rx', 2);
      g.append('text')
        .attr('x', 20)
        .attr('y', 11)
        .attr('font-size', 11)
        .attr('fill', '#444')
        .text(it.label);
    });

    const hintLegend = gClip.append('g').attr('transform', `translate(${items.length * 130 + 10}, 0)`);
    hintLegend.append('text')
      .attr('font-size', 10)
      .attr('fill', '#999')
      .text('Click red cells for Phred quality');

    const zoom = d3.zoom()
      .scaleExtent([ZOOM_MIN, ZOOM_MAX])
      .translateExtent([[0, 0], [seqLen * charWidth, innerHeight]])
      .extent([[0, 0], [innerWidth, innerHeight]])
      .on('zoom', (event) => {
        const t = event.transform;
        gClip.attr('transform', `translate(${t.x}, ${t.y}) scale(${t.k})`);
        updateLabelVisibility(t);
      });

    zoomRef.current = zoom;
    svg.call(zoom);

    svg.on('wheel.zoom', function (event) {
      event.preventDefault();
    });

  }, [refSeq, reads, layout, charWidth, rowHeight, padding, showBaseColors, highlightMismatches, title, width, updateLabelVisibility, refSeq.length, reads.length]);

  const resetZoom = useCallback(() => {
    if (!svgRef.current || !zoomRef.current) return;
    const svg = d3.select(svgRef.current);
    svg.transition().duration(300).call(zoomRef.current.transform, d3.zoomIdentity);
    updateLabelVisibility(d3.zoomIdentity);
    setVariant(null);
  }, [updateLabelVisibility]);

  const closeVariant = useCallback(() => {
    setVariant(null);
  }, []);

  const variantPopup = variant ? (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: Math.min(variant.clientX + 14, window.innerWidth - 260),
        top: Math.min(variant.clientY + 14, window.innerHeight - 230),
        background: '#fff',
        border: '1px solid #e0e0e0',
        borderRadius: 8,
        boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
        padding: '14px 18px',
        minWidth: 240,
        zIndex: 1000,
        fontFamily: '-apple-system, "Segoe UI", Helvetica, Arial, sans-serif',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <strong style={{ fontSize: 14, color: MISMATCH_COLOR }}>Variant Detected</strong>
        <span
          onClick={closeVariant}
          style={{ cursor: 'pointer', color: '#999', fontSize: 16, lineHeight: 1, userSelect: 'none' }}
        >
          ×
        </span>
      </div>
      <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
        <tbody>
          <tr>
            <td style={{ padding: '4px 0', color: '#888', whiteSpace: 'nowrap' }}>Position</td>
            <td style={{ padding: '4px 0 4px 12px', fontWeight: 600 }}>{variant.refPos}</td>
          </tr>
          <tr>
            <td style={{ padding: '4px 0', color: '#888' }}>Read</td>
            <td style={{ padding: '4px 0 4px 12px' }}>{variant.readName}</td>
          </tr>
          <tr>
            <td style={{ padding: '4px 0', color: '#888' }}>Ref → Read</td>
            <td style={{ padding: '4px 0 4px 12px' }}>
              <span style={{ color: '#222', fontWeight: 600 }}>{variant.refBase}</span>
              <span style={{ color: '#aaa', margin: '0 4px' }}>→</span>
              <span style={{ color: MISMATCH_COLOR, fontWeight: 700 }}>{variant.readBase}</span>
            </td>
          </tr>
          <tr>
            <td style={{ padding: '4px 0', color: '#888' }}>Qual Char</td>
            <td style={{ padding: '4px 0 4px 12px', fontFamily: 'monospace' }}>
              {variant.qualChar ? `"${variant.qualChar}"` : <span style={{ color: '#bbb' }}>N/A</span>}
            </td>
          </tr>
          <tr>
            <td style={{ padding: '4px 0', color: '#888' }}>Phred Q</td>
            <td style={{ padding: '4px 0 4px 12px', fontWeight: 600 }}>
              {variant.qualScore != null ? variant.qualScore : <span style={{ color: '#bbb' }}>N/A</span>}
            </td>
          </tr>
          <tr>
            <td style={{ padding: '4px 0', color: '#888' }}>P(Error)</td>
            <td style={{ padding: '4px 0 4px 12px', fontFamily: 'monospace' }}>
              {variant.errorProb != null ? variant.errorProb.toExponential(2) : <span style={{ color: '#bbb' }}>N/A</span>}
            </td>
          </tr>
        </tbody>
      </table>
      {variant.qualScore != null && (
        <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 4, background: variant.qualScore >= 30 ? '#e8f5e9' : variant.qualScore >= 20 ? '#fff8e1' : '#ffebee', fontSize: 11 }}>
          {variant.qualScore >= 30
            ? '✓ High confidence call (Q ≥ 30)'
            : variant.qualScore >= 20
            ? '⚠ Moderate confidence (20 ≤ Q < 30)'
            : '✗ Low confidence call (Q < 20)'}
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className="alignment-viewer" style={{ overflowX: 'auto', position: 'relative' }}>
      <div style={{ marginBottom: 8 }}>
        <button
          onClick={resetZoom}
          style={{
            fontSize: 12,
            padding: '4px 12px',
            cursor: 'pointer',
            border: '1px solid #ccc',
            borderRadius: 4,
            background: '#fff',
          }}
        >
          Reset Zoom
        </button>
        <span style={{ marginLeft: 12, fontSize: 11, color: '#888' }}>
          Scroll to zoom · Drag to pan · Click red cells for Phred quality
        </span>
      </div>
      <svg ref={svgRef} style={{ display: 'block' }} />
      {variantPopup}
    </div>
  );
}
