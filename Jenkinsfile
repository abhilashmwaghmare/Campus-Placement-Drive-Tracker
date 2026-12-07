// Declarative Jenkinsfile for Campus Placement & Drive Tracker
// IMPORTANT (AWS Free-Tier Contract): NEVER install Jenkins (JVM) on a 1 GB t3.micro
// alongside the app — it will OOM-crash. Run Jenkins ONLY on a separate >=2 GB host or
// local workstation with Docker agents, and deploy remotely to EC2 or k3s.

pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 20, unit: 'MINUTES')
    }

    environment {
        REGISTRY   = 'ghcr.io'
        IMAGE_TAG  = "${env.GIT_COMMIT ? env.GIT_COMMIT.take(7) : '1.0.0'}"
        EC2_HOST   = credentials('campus-ec2-host')
    }

    stages {
        stage('1. Secret Scan (Gitleaks)') {
            steps {
                sh '''
                    docker run --rm -v "$PWD:/repo:ro" zricethezav/gitleaks:v8.21.2 \
                      detect --source /repo --no-git
                '''
            }
        }

        stage('2. Build, Test & Typecheck (Node 22)') {
            steps {
                sh '''
                    docker run --rm -v "$PWD:/app" -w /app node:22.13.1-alpine3.21 sh -c "
                      npm install &&
                      npm run db:generate &&
                      npm run test &&
                      npm run typecheck &&
                      npm run build
                    "
                '''
            }
        }

        stage('3. IaC Security Scan (Checkov)') {
            steps {
                sh '''
                    docker run --rm -v "$PWD:/repo:ro" bridgecrew/checkov:3.2.369 \
                      -d /repo --framework terraform dockerfile docker_compose --compact
                '''
            }
        }

        stage('4. Build Images & Trivy CRITICAL Gate') {
            steps {
                sh '''
                    docker build --target runner   -f backend/api/Dockerfile    -t campus-placement-api:${IMAGE_TAG} .
                    docker build --target migrator -f backend/api/Dockerfile    -t campus-placement-migrator:${IMAGE_TAG} .
                    docker build --target runner   -f backend/worker/Dockerfile -t campus-placement-worker:${IMAGE_TAG} .
                    docker build --target runner   -f frontend/Dockerfile       -t campus-placement-web:${IMAGE_TAG} .
                    docker build                   -f infra/nginx/Dockerfile    -t campus-placement-nginx:${IMAGE_TAG} .

                    for svc in api migrator worker web nginx; do
                      docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
                        aquasec/trivy:0.59.1 image --severity CRITICAL --exit-code 1 --ignore-unfixed \
                        "campus-placement-${svc}:${IMAGE_TAG}"
                    done
                '''
            }
        }

        stage('5. Deploy to AWS Free-Tier EC2 (Manual Approval)') {
            when { branch 'main' }
            steps {
                input message: 'Deploy verified build to AWS Free-Tier EC2?'
                sshagent(credentials: ['campus-ec2-ssh-key']) {
                    sh '''
                        ssh -o StrictHostKeyChecking=accept-new "ubuntu@${EC2_HOST}" '
                          set -euo pipefail
                          cd /opt/campus-placement
                          git pull --ff-only origin main
                          docker compose --profile full up -d --build
                          curl -fsS http://127.0.0.1/readyz
                        '
                    '''
                }
            }
        }
    }

    post {
        always {
            echo "Pipeline finished with status: ${currentBuild.currentResult}"
        }
    }
}
