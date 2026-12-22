import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';

interface AudioVisualizerProps {
  isActive: boolean;
  color?: string;
  barCount?: number;
}

const AudioVisualizer: React.FC<AudioVisualizerProps> = ({ 
  isActive, 
  color = "#00ff41", 
  barCount = 40 
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [data, setData] = useState<number[]>(new Array(barCount).fill(10));

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;

    if (isActive) {
      interval = setInterval(() => {
        // Generate pseudo-random frequency data
        const newData = Array.from({ length: barCount }, () => Math.floor(Math.random() * 80) + 10);
        setData(newData);
      }, 100);
    } else {
      // Flatline if not active
      setData(new Array(barCount).fill(2));
    }

    return () => clearInterval(interval);
  }, [isActive, barCount]);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;

    // Clear previous renders
    svg.selectAll("*").remove();

    const xScale = d3.scaleBand()
      .domain(d3.range(data.length).map(String))
      .range([0, width])
      .padding(0.4);

    const yScale = d3.scaleLinear()
      .domain([0, 100])
      .range([height, 0]);

    svg.selectAll("rect")
      .data(data)
      .join("rect")
      .attr("x", (d, i) => xScale(String(i)) || 0)
      .attr("y", d => yScale(d))
      .attr("width", xScale.bandwidth())
      .attr("height", d => height - yScale(d))
      .attr("fill", color)
      .attr("opacity", 0.8)
      .attr("rx", 2); // Rounded corners for bars

  }, [data, color]);

  return (
    <div className="w-full h-24 bg-transparent overflow-hidden">
      <svg ref={svgRef} className="w-full h-full" style={{ filter: 'drop-shadow(0 0 10px rgba(184,255,60,0.35))' }} />
    </div>
  );
};

export default AudioVisualizer;