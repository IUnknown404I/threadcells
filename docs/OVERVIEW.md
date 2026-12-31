# Start here: What is ThreadCells?

Run coding agents on a Windows PC (x64 preview), Linux workstation or Linux server. Each session brings together the project, agent terminals, tasks and results. ThreadCells manages Git worktrees, tracks work across model responses and lets you control capacity, write access, protected changes and final review.

If you can use Git, SSH, and a command-line coding agent, you have enough background to start. You do not need to understand ThreadCells's internal architecture before launching useful work.

## Why use it?

A single coding-agent terminal is easy to understand. Multiple terminals become harder: two agents can edit the same branch, a build can exhaust memory, a supervisor can disappear before collecting a review, and a completed terminal does not necessarily mean the requested mission is complete.

ThreadCells makes those relationships explicit and maintains its own operating environment. It is particularly useful when you want to:

- keep long-running agents visible and reconnectable;
- give parallel workers separate managed worktrees;
- let a supervisor delegate implementation and review;
- let results and Inbox messages return without manually copying between terminals;
- continue one logical mission across provider turns and normal restarts;
- limit model turns, active work, and heavy host tasks independently;
- preserve results even after a terminal exits;
- monitor host pressure and safely clean disposable ThreadCells runtime, log, cache, build, and release debris;
- require an owner decision before a sensitive or ambiguous step.

ThreadCells is designed for one trusted operator or a small trusted team on a host they control. It is not a hostile multi-tenant sandbox.

## The basic loop

```text
Create a session and choose a project and agent
        ↓
Give the agent or supervisor the job
        ↓
Watch the coordinated workflow and host state
        ↓
ThreadCells continues eligible work across model turns
        ↓
Step in only for an explicit owner decision or final review
```

The agent still runs through its native provider CLI. ThreadCells coordinates the surrounding work; it does not replace the provider. Housekeeping protects active work, durable state, backups, and current/recovery releases while reclaiming only candidates whose ownership and eligibility can be proven. That reduces manual babysitting of ThreadCells debris, but it is not a promise that the physical host can never fail.

## Your first session

1. [Quick setup](../QUICK_SETUP.md) checks the host, builds the application and starts the server.
2. If a check fails or you want to install manually, open [Installation](INSTALLATION.md).
3. Connecting from another computer? Follow [Remote access](REMOTE_ACCESS.md) before opening the console.
4. In [Your first project and agent](FIRST_AGENT.md), ask for a small edit and send the diff to a second agent.
5. Read [Core concepts](CONCEPTS.md) to see how projects, sessions and workflows fit together.

After that, [Providers](PROVIDERS.md), [Profiles](PROFILES.md), and [Workflows and durable results](WORKFLOWS_AND_RESULTS.md) explain the main operating model. [Operations](OPERATIONS.md) covers the routine checks that keep an installation healthy.

## What ThreadCells does not do

ThreadCells worktrees organize writes; they do not sandbox an agent from the host. ThreadCells also does not add general login protection to the Web UI. Keep the server loopback-only and use SSH forwarding or an authenticated reverse proxy for remote access.

The current release is a technical preview. Read [Security model](SECURITY_MODEL.md) and [Limitations](LIMITATIONS.md) before placing valuable repositories under agent control.

## Creator and maintainer

ThreadCells was created and is maintained by [Subaev Ruslan](https://github.com/IUnknown404I), with contributions from the ThreadCells community. It grew from the practical need to operate multiple native CLI coding agents with stronger operational control, durable results, and resource safety.
