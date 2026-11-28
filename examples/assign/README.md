# Parallel dataset analysis

The supervisor assigns one dataset per analyst and uses a blocking handoff to
prepare the report template. Each analyst submits its calculations through
`complete_workflow` with the current logical turn. ThreadCells delivers an
immutable result ID to the parent. After reading and incorporating the
calculations, the supervisor acknowledges each result and assembles the report.

## Setup

1. Start the ThreadCells server (the compatible command name remains available):
```bash
cao-server
```

2. Install the agent profiles:
```bash
cao install examples/assign/analysis_supervisor.md
cao install examples/assign/data_analyst.md
cao install examples/assign/report_generator.md
```

3. Launch the supervisor:
```bash
# Using default provider (kiro_cli)
cao launch --agents analysis_supervisor

# Or specify a different provider
cao launch --agents analysis_supervisor --provider claude_code
cao launch --agents analysis_supervisor --provider codex
cao launch --agents analysis_supervisor --provider copilot_cli
cao launch --agents analysis_supervisor --provider gemini_cli
cao launch --agents analysis_supervisor --provider kimi_cli
```

## Usage

In the supervisor terminal, try this example task:

```
Analyze these datasets and create a comprehensive report:
- Dataset A: [1, 2, 3, 4, 5]
- Dataset B: [10, 20, 30, 40, 50]
- Dataset C: [5, 15, 25, 35, 45]

Calculate mean, median, and standard deviation for each dataset.
Generate a professional report with the analysis results.
```

## Waiting for results

Yield when all independent tasks have been dispatched and the report depends
on their results. A restarted parent can receive an unacknowledged result again.
Use its result ID to incorporate it once. For a timed-out handoff, resume the
same terminal with its returned wait slice.
