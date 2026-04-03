use crate::models::{
    decode_ascii, decode_utf8_lossy, encode_hex, RecordAnnotation, RawPacket, ScriptTransform,
};
use anyhow::{Context as _, Result};
use rquickjs::{Context, Function, Object, Runtime};

pub fn validate_script(source: &str) -> Result<()> {
    let runtime = Runtime::new()?;
    let context = Context::full(&runtime)?;

    context.with(|ctx| -> Result<()> {
        install_api(ctx.clone())?;
        ctx.eval::<(), _>(source)?;
        let globals = ctx.globals();
        let _: Function = globals
            .get("transform")
            .context("script must define a global transform(packet) function")?;
        Ok(())
    })
}

pub fn transform_packet(source: &str, packet: &RawPacket) -> Result<ScriptTransform> {
    let runtime = Runtime::new()?;
    let context = Context::full(&runtime)?;

    context.with(|ctx| -> Result<ScriptTransform> {
        install_api(ctx.clone())?;
        ctx.eval::<(), _>(source)?;

        let globals = ctx.globals();
        let transform: Function = globals
            .get("transform")
            .context("script must define a global transform(packet) function")?;

        let js_packet = Object::new(ctx)?;
        js_packet.set("workspaceId", packet.workspace_id.clone())?;
        js_packet.set("timestamp", packet.timestamp)?;
        js_packet.set("direction", packet.direction.as_str())?;
        js_packet.set("rawBytes", packet.raw_bytes.clone())?;

        let result: Object = transform.call((js_packet,))?;
        let drop = result.get::<_, Option<bool>>("drop")?.unwrap_or(false);
        let raw_bytes = result.get::<_, Option<Vec<u8>>>("rawBytes")?;
        let text_preview = result.get::<_, Option<String>>("textPreview")?;
        let annotation_text = result
            .get::<_, Option<Vec<String>>>("annotationText")?
            .unwrap_or_default();
        let sample_values = result
            .get::<_, Option<Vec<f64>>>("sampleValues")?
            .unwrap_or_default();

        Ok(ScriptTransform {
            drop,
            raw_bytes,
            text_preview,
            annotations: annotation_text
                .into_iter()
                .map(|value| RecordAnnotation {
                    label: "script".to_string(),
                    value,
                })
                .collect(),
            sample_values,
        })
    })
}

fn install_api(ctx: rquickjs::Ctx<'_>) -> Result<()> {
    let globals = ctx.globals();
    let helix = Object::new(ctx.clone())?;

    helix.set(
        "utf8",
        Function::new(ctx.clone(), |bytes: Vec<u8>| decode_utf8_lossy(&bytes))?,
    )?;
    helix.set(
        "ascii",
        Function::new(ctx.clone(), |bytes: Vec<u8>| decode_ascii(&bytes))?,
    )?;
    helix.set(
        "hex",
        Function::new(ctx.clone(), |bytes: Vec<u8>| encode_hex(&bytes))?,
    )?;
    helix.set(
        "bytes",
        Function::new(ctx, |values: Vec<i32>| -> Result<Vec<u8>, rquickjs::Error> {
            values
                .into_iter()
                .map(|value| {
                    u8::try_from(value)
                        .map_err(|_| rquickjs::Error::new_from_js_message("number", "u8", "value must be within 0..=255"))
                })
                .collect()
        })?,
    )?;
    globals.set("Helix", helix)?;
    Ok(())
}
