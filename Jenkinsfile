pipeline {
  agent any
  tools { nodejs "NodeJS 20" }
  options { timestamps(); ansiColor('xterm'); buildDiscarder(logRotator(numToKeepStr: '15')) }
  environment {
    DOCKERHUB_USER = "dhilshaps12"
    IMAGE_NAME     = "jenkins-hd-demo"
    STAGING_URL    = "http://host.docker.internal:8081/health"
    PROD_URL       = "http://host.docker.internal:8082/health"
    DOCKERHUB_PASS = credentials('dockerhub-credentials')
  }
  stages {
    stage('Checkout') {
      steps {
        checkout scm
        sh 'git rev-parse --short HEAD > GIT_COMMIT.txt'
        script { currentBuild.displayName = "#${BUILD_NUMBER} - ${readFile("GIT_COMMIT.txt").trim()}" }
      }
    }
    stage('Build') {
      steps {
        sh '''
          npm ci
          npm run build || true
          docker build -t $DOCKERHUB_USER/$IMAGE_NAME:build-$BUILD_NUMBER .
        '''
      }
    }
    stage('Test') {
      steps { sh 'npm test -- --testLocationInResults' }
      post {
        always {
          junit allowEmptyResults: true, testResults: '**/junit*.xml,junit.xml'
          publishHTML([reportDir: 'coverage/lcov-report', reportFiles: 'index.html', reportName: 'Coverage'])
        }
        unsuccessful { error('Tests failed') }
      }
    }
    stage('Code Quality (SonarQube)') {
      steps {
        withSonarQubeEnv('local-sonar') {
          sh '''
            ./node_modules/.bin/jest --coverage --coverageReporters=lcov --silent || true
            wget -qO sonar-scanner.zip https://binaries.sonarsource.com/Distribution/sonar-scanner-cli/sonar-scanner-5.0.1.3006-linux.zip
            rm -rf sonar-scanner && mkdir sonar-scanner
            unzip -qq sonar-scanner.zip -d sonar-scanner
            ./sonar-scanner/sonar-scanner-*/bin/sonar-scanner
          '''
        }
      }
    }
    stage('Security (Trivy)') {
      steps {
        sh '''
          docker run --rm -v $PWD:/workspace aquasec/trivy:latest fs --exit-code 0 --severity HIGH,CRITICAL /workspace > trivy-fs.txt || true
          docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest image --exit-code 0 --severity HIGH,CRITICAL $DOCKERHUB_USER/$IMAGE_NAME:build-$BUILD_NUMBER > trivy-image.txt || true
          grep -E "HIGH|CRITICAL" trivy-fs.txt | head -n 20 || true
          grep -E "HIGH|CRITICAL" trivy-image.txt | head -n 20 || true
        '''
      }
      post { always { archiveArtifacts artifacts: 'trivy-*.txt', fingerprint: true } }
    }
    stage('Deploy (Staging)') {
      steps {
        sh '''
          docker compose -f docker-compose.staging.yml build
          docker compose -f docker-compose.staging.yml up -d
          for i in {1..20}; do
            STATUS=$(curl -s -o /dev/null -w "%{http_code}" $STAGING_URL || true)
            [ "$STATUS" = "200" ] && exit 0
            sleep 3
          done
          exit 1
        '''
      }
    }
    stage('Release (Tag & Push)') {
      when { anyOf { buildingTag(); branch 'main' } }
      steps {
        sh '''
          docker tag $DOCKERHUB_USER/$IMAGE_NAME:build-$BUILD_NUMBER $DOCKERHUB_USER/$IMAGE_NAME:prod
          echo "$DOCKERHUB_PASS" | docker login -u "$DOCKERHUB_USER" --password-stdin
          docker push $DOCKERHUB_USER/$IMAGE_NAME:prod
        '''
      }
    }
    stage('Deploy (Prod)') {
      when { anyOf { buildingTag(); branch 'main' } }
      steps {
        sh '''
          docker compose -f docker-compose.prod.yml pull || true
          docker compose -f docker-compose.prod.yml up -d
          for i in {1..20}; do
            STATUS=$(curl -s -o /dev/null -w "%{http_code}" $PROD_URL || true)
            [ "$STATUS" = "200" ] && exit 0
            sleep 3
          done
          exit 1
        '''
      }
    }
    stage('Monitoring & Alerting') {
      steps {
        sh '''
          START=$(date +%s%3N)
          HTTP=$(curl -s -o /dev/null -w "%{http_code}" $PROD_URL || true)
          END=$(date +%s%3N)
          LATENCY=$((END-START))
          echo "latency_ms=$LATENCY status=$HTTP" | tee monitoring.txt
          if [ "$HTTP" != "200" ] || [ "$LATENCY" -gt 1000 ]; then exit 1; fi
        '''
      }
      post { always { archiveArtifacts artifacts: 'monitoring.txt', fingerprint: true } }
    }
  }
  post { always { echo "Build finished: ${currentBuild.currentResult}" } }
}

