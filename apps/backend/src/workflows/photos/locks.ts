/**
 * Serializes the photo file queue: attaching and removing a photo take it
 * after the Restaurant's lock, and the cleanup job takes it alone.
 */
export const PHOTO_FILES_LOCK_KEY = "photo-files"
