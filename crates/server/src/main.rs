use clap::Parser;
use club_server::{
    App,
    ai::{Model, claude::Claude, demo::Demo, skills::Skills},
    db::Db,
    library, router, seed, teacher,
};
use std::{net::SocketAddr, path::PathBuf, sync::Arc};

/// The Learning Club server.
#[derive(Parser)]
struct Args {
    /// Use scripted replies instead of a real AI. Needs no key and costs nothing.
    #[arg(long)]
    demo: bool,
    /// Address to listen on. Use 0.0.0.0:8787 to let other devices connect.
    #[arg(long, env = "CLUB_BIND", default_value = "127.0.0.1:8787")]
    bind: SocketAddr,
    /// Database file. Defaults to club.db, or demo.db with --demo.
    #[arg(long, env = "CLUB_DB")]
    db: Option<PathBuf>,
    /// Folder with the built app screens.
    #[arg(long, env = "CLUB_WEB", default_value = "app/dist")]
    web_dir: PathBuf,
    /// Folder with the libraries children's projects can use.
    #[arg(long, env = "CLUB_LIB", default_value = "app/lib")]
    lib_dir: PathBuf,
    /// Read the AI skills from this folder instead of the built-in copies.
    #[arg(long, env = "CLUB_SKILLS")]
    skills_dir: Option<PathBuf>,
    /// Say which ready-made kits the AI has used, and which systems it had to
    /// write itself, then stop.
    #[arg(long)]
    kit_report: bool,
}

type Failure = Box<dyn std::error::Error>;

#[tokio::main]
async fn main() -> std::process::ExitCode {
    match run().await {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            std::process::ExitCode::FAILURE
        }
    }
}

async fn run() -> Result<(), Failure> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
    let args = Args::parse();
    if args.kit_report {
        let path = args.db.unwrap_or_else(|| "club.db".into());
        if !path.exists() {
            return Err(format!(
                "There's no {}. Use --db to say where it is.",
                path.display()
            )
            .into());
        }
        let db = Db::open(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        println!("{}", db.tx(|c| library::report(c)).map_err(|e| e.1)?);
        return Ok(());
    }
    let skills = Skills::load(args.skills_dir.as_deref())?;
    let model: Arc<dyn Model> = if args.demo {
        Arc::new(Demo::default())
    } else {
        const HELP: &str = "Set ANTHROPIC_API_KEY, or add --demo to try the app without one.";
        let client = anthropic::Client::from_env()
            .map_err(|e| format!("Claude isn't set up: {e}\n{HELP}"))?;
        let claude = Claude::new(client, skills.clone());
        match claude.ready().await {
            Ok(None) => {}
            Ok(Some(e)) => println!("Couldn't reach Claude just now, so lessons may fail: {e}"),
            Err(e) => return Err(format!("Claude can't be used: {e}\n{HELP}").into()),
        }
        Arc::new(claude)
    };
    let path = args
        .db
        .unwrap_or_else(|| if args.demo { "demo.db" } else { "club.db" }.into());
    let db = Db::open(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    let app = App::new(db, model, skills, args.demo);

    if args.demo {
        if let Some(logins) = seed::demo(&app, args.bind.ip().is_loopback()).map_err(|e| e.1)? {
            println!("Demo logins:");
            for l in logins {
                println!("  {:<8}{}", l.who, l.secret);
            }
        } else {
            println!(
                "Using the accounts already in {}. Delete that file to start the demo afresh.",
                path.display()
            );
        }
    } else {
        println!(
            "Setup code for the first mentor (ignored once one exists): {}",
            app.setup_code
        );
    }
    let web = args
        .web_dir
        .join("index.html")
        .exists()
        .then_some(args.web_dir);
    if web.is_none() {
        println!(
            "No built screens found, so this only serves the API. See README.md to build them."
        );
    }
    let lib = args
        .lib_dir
        .join("imports.json")
        .exists()
        .then_some(args.lib_dir);
    if lib.is_none() {
        println!(
            "No libraries found, so projects can't use 3D, game engines, Python and so on. See README.md."
        );
    }
    teacher::resume(&app).map_err(|e| e.1)?;
    let listener = tokio::net::TcpListener::bind(args.bind).await?;
    println!(
        "Learning Club is running at http://{}",
        listener.local_addr()?
    );
    let serving = axum::serve(
        listener,
        router(app, web, lib).into_make_service_with_connect_info::<SocketAddr>(),
    );
    // Live-update connections never end by themselves, so don't wait for them.
    tokio::select! {
        r = serving => r?,
        _ = tokio::signal::ctrl_c() => println!("Stopped."),
    }
    Ok(())
}
