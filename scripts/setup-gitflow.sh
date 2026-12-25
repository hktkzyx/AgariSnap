#!/bin/sh
# Git Flow AVH reads repository-local configuration, which isn't cloned.
set -eu

git flow version
git rev-parse --verify HEAD >/dev/null
if [ -n "$(git status --porcelain)" ]; then
    echo "请先处理工作区中的改动，再初始化 Gitflow。" >&2
    exit 1
fi

if ! git show-ref --verify --quiet refs/heads/main; then
    git branch --track main origin/main
fi
if ! git show-ref --verify --quiet refs/heads/develop; then
    if git show-ref --verify --quiet refs/remotes/origin/develop; then
        git branch --track develop origin/develop
    else
        git branch --no-track develop main
    fi
fi

git config --local gitflow.branch.master main
git config --local gitflow.branch.develop develop
for kind in feature bugfix release hotfix support; do
    git config --local "gitflow.prefix.$kind" "$kind/"
done
git config --local gitflow.prefix.versiontag v
git config --local gitflow.feature.finish.no-ff true
git config --local gitflow.bugfix.finish.no-ff true

git flow config list
