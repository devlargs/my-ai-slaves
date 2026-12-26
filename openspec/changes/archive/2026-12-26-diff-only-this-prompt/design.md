# Design

## Snapshots outside the repo

At a run's start and end the working tree is written as a git tree using a copy of the index (`GIT_INDEX_FILE`) and an
object folder (`GIT_OBJECT_DIRECTORY`, with the repo's as its alternate) in a temp folder on the repo's machine. Nothing
in the repo's `.git` changes. Copying the index keeps git's stat cache, so only changed files are read. The patch is the
diff of the two trees, so committing during the run makes no difference.

Comparing `git status` before and after was rejected: it can't show what changed inside a file that was already dirty.

## Pulled commits

A run often starts with `git pull`. When HEAD gained commits whose committer date is before the run's start, the paths
they changed (and that weren't dirty) take the pulled version in the start tree, so only later work is left.

## Stored patches

The patch is stored, not the trees: it needs no objects to survive in the repo and can be read on another computer.
A crash leaves the start snapshot in the temp folder; the next start finishes it.

A failure to record never fails a run: the diff then falls back to the changes since the start commit.
