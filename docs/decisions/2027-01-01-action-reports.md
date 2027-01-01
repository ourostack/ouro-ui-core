# Decision: one report of what somebody did, in every kit

Status: accepted, 2027-01-01. [#430](https://github.com/ourostack/ouro-ui-core/issues/430), part of [ourostack/ouro-ui#7944](https://github.com/ourostack/ouro-ui/issues/7944), which settled the shape.

## Why

Each app counted what people do in its own way, or not at all. Web and Apple now send the same report, and Android and Windows are to follow. Written four times with nothing shared, one kit could count a timeout as cancelled while another counts it as failed, and a question asked across platforms would get a wrong answer that nobody notices.

## Decision

[The page](../../standard/hx/action-reports.md) holds the rule, [`src/action-reports.mts`](../../src/action-reports.mts) the names and the reading of an outcome, and [`action-reports.cases.json`](../../standard/hx/action-reports.cases.json) the cases every kit replays on its own wrapper. Core ships no wrapper for kits to use, because timing, cancelling and refusing typed text when an app is built belong to each language.

**The report has three outcomes.** They answer one question: does the app know it worked?

**An `uncertain` Ouro Action is `failed`.** The state means the action may or may not have happened ([`ax-outcome`](https://github.com/ourostack/ouro-ui/blob/main/docs/ax/ax-outcome.md)). The choices were:

- **`failed`, chosen.** A server that doesn't answer in time leaves an app just as unsure, and that is already `failed`. The same event then reads the same whether or not the app used an Ouro Action. Its cost is that a failure rate includes some actions that did happen.
- **No report.** The least reliable moments would go missing, and the app would look better than it feels.
- **`cancelled`.** Nobody stopped it.
- **A fourth outcome.** Every app's questions would need to handle it, for a difference the action's own outcome already records.

**`queued`, `needs-human` and `planned` send nothing.** The first two have no result yet, and the third is a dry run. Counting them as worked would claim what the app doesn't know.

**`cancelled` and `declined` are `cancelled`.** [Windows' outcomes](https://github.com/ourostack/ouro-ui-windows/blob/main/src/Ouro.Actions/Runtime.cs) have these two states for an action that was stopped or that the person said no to. They read like any other stop.

## Prior art

- **Adopt:** [web's action reports](https://github.com/ourostack/ouro-ui/pull/7962) for the shape, the rule for names and how each ending is read. [Apple's](https://github.com/ourostack/ouro-ui-apple/pull/1016) use the same.
- **Borrow:** [Web Vitals](https://github.com/GoogleChrome/web-vitals#send-the-results-to-an-analytics-endpoint) hands each measurement to the app's own function and leaves where it goes to the app.
- **Borrow:** OpenTelemetry records an experiment as [a flag's key and the variant a person got](https://github.com/open-telemetry/semantic-conventions/blob/main/docs/feature-flags/feature-flags-events.md), which became `experiment` and `version`.
- **Borrow:** [gRPC's status codes](https://github.com/grpc/grpc/blob/master/doc/statuscodes.md) keep a deadline that passed apart from a cancelled call, and say a passed deadline may be reported even when the work completed. Running out of time and `uncertain` are `failed` on the same terms.
- **Ignore:** [OpenTelemetry's span status](https://github.com/open-telemetry/opentelemetry-specification/blob/main/specification/trace/api.md#set-status), which libraries leave unset unless there is an error, and which can carry a description. Here `worked` has to be known, and error text stays out.
- **Adopt:** [the shared pieces](2027-01-01-shared-pieces.md) for how a rule is shared: an import-free module, a versioned file of cases and a comparison any kit can run.

## Consequences

Web and Apple count returned `uncertain` and `queued` outcomes as `worked` today, which these cases fail. [Web](https://github.com/ourostack/ouro-ui/issues/7987) and [Apple](https://github.com/ourostack/ouro-ui-apple/issues/1017) each have an issue to fix it and run the cases. No kit counts as agreeing until its own run passes.
