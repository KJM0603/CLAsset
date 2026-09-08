package com.classet;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ClassetApplication {

    public static void main(String[] args) {
        SpringApplication.run(ClassetApplication.class, args);
    }
}
