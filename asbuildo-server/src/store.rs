use crate::{db::MongoStore, disk_store::DiskStore, error::AppError};
use asbuildo_core::session::DeletedMediaItem;
use serde_json::Value;

pub const SYNC_BODY_MAX_BYTES: usize = 8 * 1024 * 1024;
pub const SYNC_BODY_MAX_BYTES_MEDIA: usize = 16 * 1024 * 1024;
pub const MAX_STORE_SNAPSHOTS: usize = 32;

#[derive(Debug, Clone, Default)]
pub struct PutSessionOpts {
    pub library_meta: Option<Value>,
    pub prune_media: bool,
    pub media_sync_mode: Option<String>,
    pub deleted_media: Vec<DeletedMediaItem>,
}

#[derive(Clone)]
pub enum SyncBackend {
    Disk(DiskStore),
    Mongo(MongoStore),
}

impl SyncBackend {
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Disk(_) => "disk",
            Self::Mongo(_) => "mongo",
        }
    }

    pub async fn is_session_deleted(&self, session_id: &str) -> Result<bool, AppError> {
        match self {
            Self::Disk(s) => s.is_session_deleted(session_id).await,
            Self::Mongo(s) => s.is_session_deleted(session_id).await,
        }
    }

    pub async fn read_library(&self) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.read_library().await,
            Self::Mongo(s) => s.read_library().await,
        }
    }

    pub async fn get_session(
        &self,
        session_id: &str,
        include_photo: bool,
    ) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.get_session(session_id, include_photo).await,
            Self::Mongo(s) => s.get_session(session_id, include_photo).await,
        }
    }

    pub async fn put_session(&self, body: &Value, opts: PutSessionOpts) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.put_session(body, opts).await,
            Self::Mongo(s) => s.put_session(body, opts).await,
        }
    }

    pub async fn delete_session(&self, session_id: &str) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.delete_session(session_id).await,
            Self::Mongo(s) => s.delete_session(session_id).await,
        }
    }

    pub async fn list_snapshots(&self) -> Result<Vec<Value>, AppError> {
        match self {
            Self::Disk(s) => s.list_snapshots().await,
            Self::Mongo(s) => s.list_snapshots().await,
        }
    }

    pub async fn put_snapshot(&self, snap: &Value) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.put_snapshot(snap).await,
            Self::Mongo(s) => s.put_snapshot(snap).await,
        }
    }

    pub async fn delete_snapshot(&self, snap_id: &str) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.delete_snapshot(snap_id).await,
            Self::Mongo(s) => s.delete_snapshot(snap_id).await,
        }
    }

    pub async fn get_catalog(&self) -> Result<Vec<Value>, AppError> {
        match self {
            Self::Disk(s) => s.get_catalog().await,
            Self::Mongo(s) => s.get_catalog().await,
        }
    }

    pub async fn put_catalog(&self, body: &Value) -> Result<Vec<Value>, AppError> {
        match self {
            Self::Disk(s) => s.put_catalog(body).await,
            Self::Mongo(s) => s.put_catalog(body).await,
        }
    }

    pub async fn put_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
        body: &Value,
    ) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.put_measurement_asset(session_id, asset_id, body).await,
            Self::Mongo(s) => s.put_measurement_asset(session_id, asset_id, body).await,
        }
    }

    pub async fn get_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
    ) -> Result<Value, AppError> {
        match self {
            Self::Disk(s) => s.get_measurement_asset(session_id, asset_id).await,
            Self::Mongo(s) => s.get_measurement_asset(session_id, asset_id).await,
        }
    }

    pub async fn save_photo_job_journal(&self, job: &Value) -> Result<(), AppError> {
        match self {
            Self::Disk(_) => Ok(()),
            Self::Mongo(s) => s.save_measurement_photo_job(job).await,
        }
    }

    pub async fn load_photo_job_journal(
        &self,
        session_id: &str,
        request_id: &str,
    ) -> Result<Option<Value>, AppError> {
        match self {
            Self::Disk(_) => Ok(None),
            Self::Mongo(s) => s.load_measurement_photo_job(session_id, request_id).await,
        }
    }

    pub async fn purge_photo_job_journals(&self, session_id: &str) -> Result<(), AppError> {
        match self {
            Self::Disk(_) => Ok(()),
            Self::Mongo(s) => s.purge_measurement_photo_jobs(session_id).await,
        }
    }

    pub async fn ping_ready(&self) -> bool {
        match self {
            Self::Disk(s) => s.ping_ready().await,
            Self::Mongo(s) => s.ping().await,
        }
    }
}
